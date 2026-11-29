import React, { useEffect, useState } from 'react';
import { Order } from '../../types';
import { getOrderDisplayNumber, REJECTION_REASONS } from './orderHelpers';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog';
import { Button } from '../../components/ui/button';
import { Label } from '../../components/ui/label';
import { RadioGroup, RadioGroupItem } from '../../components/ui/radio-group';
import { Textarea } from '../../components/ui/textarea';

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
    <Dialog
      open={open && orders.length > 0}
      onOpenChange={(next) => {
        if (!next && !isSubmitting) onClose();
      }}
    >
      <DialogContent className="w-full h-dvh max-w-none rounded-none sm:h-auto sm:w-[calc(100%-2rem)] sm:max-w-md p-0 gap-0 overflow-hidden sm:max-h-[92dvh] sm:rounded-3xl flex flex-col">
        <DialogHeader className="px-4 pt-[max(0.875rem,env(safe-area-inset-top))] sm:pt-3.5 pb-2.5 pr-12 border-b border-slate-100 text-left space-y-1 shrink-0">
          <DialogTitle className="text-base font-bold text-slate-900 leading-snug">
            {title}
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500 leading-relaxed">
            Por favor, indica el motivo del rechazo. Esta acción no se puede deshacer.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden">
          <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2">
            <RadioGroup
              value={selectedReason}
              onValueChange={setSelectedReason}
              className="gap-1.5"
            >
              {REJECTION_REASONS.map((reason, idx) => {
                const active = selectedReason === reason;
                const radioId = `reject-reason-${idx}`;
                return (
                  <Label
                    key={reason}
                    htmlFor={radioId}
                    className={`flex items-center justify-between gap-2.5 min-h-11 px-3 py-2.5 sm:py-2 rounded-xl border text-sm cursor-pointer transition-colors font-normal ${
                      active
                        ? 'border-[#164e43] bg-[#ecfdf5]/70 text-slate-900 font-semibold'
                        : 'border-slate-200 hover:border-slate-300 text-slate-700 bg-white'
                    }`}
                  >
                    <span>{reason}</span>
                    <RadioGroupItem id={radioId} value={reason} />
                  </Label>
                );
              })}
            </RadioGroup>

            <div className="pt-1.5 space-y-1">
              <Label htmlFor="reject-order-comment" className="text-xs font-semibold text-slate-700">
                Comentario (opcional)
              </Label>
              <Textarea
                id="reject-order-comment"
                rows={3}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Agrega un comentario aquí"
                className="rounded-xl border-slate-200 text-base sm:text-sm resize-none focus-visible:border-[#164e43]"
              />
            </div>
          </div>

          <DialogFooter className="px-4 py-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:py-2.5 border-t border-slate-100 bg-white flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={isSubmitting}
              className="w-full sm:w-auto h-11 sm:h-9 rounded-xl text-sm font-semibold select-none"
            >
              Volver
            </Button>
            <Button
              type="submit"
              variant="destructive"
              disabled={isSubmitting}
              className="w-full sm:w-auto h-11 sm:h-9 rounded-xl text-sm font-bold select-none"
            >
              {isSubmitting ? 'Rechazando...' : 'Confirmar rechazo'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

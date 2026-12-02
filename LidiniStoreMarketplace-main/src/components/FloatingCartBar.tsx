import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { SpinningNumber } from '@/components/motion/spinning-number';
import { formatMoney } from '../utils/formatters';
import { useTheme } from '../context/ThemeContext';
import { useCart } from '../context/CartContext';

interface FloatingCartBarProps {
  hideDecimals: boolean;
  currencySymbol?: string;
}

export const FloatingCartBar: React.FC<FloatingCartBarProps> = React.memo(({
  hideDecimals,
  currencySymbol = 'S/',
}) => {
  const { primaryColor } = useTheme();
  const { itemCount, totalAmount, setIsCartOpen, isCartOpen, isCheckoutOpen } = useCart();

  const isVisible = itemCount > 0 && !isCartOpen && !isCheckoutOpen;
  const formattedTotal = formatMoney(totalAmount, hideDecimals, currencySymbol);

  return (
    <AnimatePresence>
      {isVisible && (
        <motion.div
          initial={{ y: 28, opacity: 0, scale: 0.96 }}
          animate={{ y: 0, opacity: 1, scale: 1 }}
          exit={{ y: 28, opacity: 0, scale: 0.96 }}
          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
          className="fixed bottom-4 inset-x-0 z-40 flex justify-center px-6 sm:px-4 pointer-events-none"
        >
          <Button
            type="button"
            onClick={() => setIsCartOpen(true)}
            style={{ backgroundColor: primaryColor }}
            className="pointer-events-auto h-auto w-full sm:max-w-sm flex items-center justify-between gap-4 px-5 sm:px-6 py-3.5 rounded-lg text-white font-medium shadow-2xl hover:brightness-110 active:scale-[0.97] transition-all duration-150 border-0"
          >
            <span className="text-base font-bold tracking-wide">
              Tu pedido
            </span>
            <Badge
              variant="secondary"
              className="bg-black/25 hover:bg-black/25 text-white border-0 px-2.5 py-0.5 rounded text-xs sm:text-[13px] font-semibold tabular-nums h-auto"
            >
              <SpinningNumber value={String(itemCount)} />
              <span className="ml-1">{itemCount === 1 ? 'item' : 'items'}</span>
            </Badge>
            <SpinningNumber
              value={formattedTotal}
              className="text-base font-bold"
            />
          </Button>
        </motion.div>
      )}
    </AnimatePresence>
  );
});

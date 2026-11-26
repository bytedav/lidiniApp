import React, { useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { cn } from '@/src/lib/utils';

export interface ConfettiProps {
  fire?: boolean;
  className?: string;
  colors?: string[];
  count?: number;
}

const DEFAULT_COLORS = ['#164e43', '#10b981', '#86efac', '#f59e0b', '#a855f7'];

export const Confetti: React.FC<ConfettiProps> = ({
  fire = false,
  className,
  colors = DEFAULT_COLORS,
  count = 28,
}) => {
  const particles = useMemo(() => {
    return Array.from({ length: count }, (_, i) => {
      const angle = (i / count) * Math.PI * 2 + ((i % 3) - 1) * 0.25;
      const distance = 60 + (i % 5) * 28;
      const x = Math.cos(angle) * distance;
      const y = Math.sin(angle) * distance - 35;
      const rotate = ((i * 73) % 360) - 180;
      const size = 6 + (i % 3) * 2;
      const color = colors[i % colors.length];
      return { id: i, x, y, rotate, size, color, delay: (i % 4) * 0.03 };
    });
  }, [count, colors]);

  return (
    <AnimatePresence>
      {fire && (
        <div
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute inset-0 overflow-hidden flex items-center justify-center',
            className
          )}
        >
          {particles.map((p) => (
            <motion.span
              key={p.id}
              initial={{ opacity: 1, x: 0, y: 0, scale: 0.4, rotate: 0 }}
              animate={{
                opacity: [1, 1, 0],
                x: p.x,
                y: [0, p.y - 20, p.y + 45],
                scale: [0.4, 1, 0.7],
                rotate: p.rotate,
              }}
              transition={{
                duration: 1.35,
                delay: p.delay,
                ease: 'easeOut',
              }}
              style={{
                position: 'absolute',
                width: p.size,
                height: p.size * 0.6,
                backgroundColor: p.color,
                borderRadius: 2,
              }}
            />
          ))}
        </div>
      )}
    </AnimatePresence>
  );
};

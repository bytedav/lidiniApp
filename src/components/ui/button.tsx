import * as React from 'react';
import { Slot } from 'radix-ui';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/src/lib/utils';

const buttonVariants = cva(
  'relative inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-xl font-semibold transition-all duration-150 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*="size-"])]:size-5 md:[&_svg:not([class*="size-"])]:size-4 shrink-0 [&_svg]:shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-ring/50 cursor-pointer active:scale-[0.98] disabled:active:scale-100',
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground shadow-2xs hover:bg-[#143d31]',
        destructive: 'bg-destructive text-destructive-foreground shadow-2xs hover:bg-rose-700',
        outline:
          'border border-border bg-white text-slate-800 shadow-2xs hover:bg-slate-50 hover:text-slate-900',
        secondary: 'bg-secondary text-secondary-foreground hover:bg-slate-200/80',
        soft: 'bg-emerald-50 text-[#164e43] hover:bg-emerald-100 border border-emerald-200/70',
        ghost: 'text-slate-700 hover:bg-slate-100 hover:text-slate-900',
        link: 'text-primary underline-offset-4 hover:underline',
      },
      size: {
        xs: 'h-9 md:h-7 rounded-xl md:rounded-lg px-3 md:px-2.5 text-xs max-md:after:content-[""] max-md:after:absolute max-md:after:-inset-y-1 max-md:after:inset-x-0',
        sm: 'h-10 md:h-8 rounded-xl md:rounded-lg px-3.5 md:px-3 text-sm md:text-xs max-md:after:content-[""] max-md:after:absolute max-md:after:-inset-y-0.5 max-md:after:inset-x-0',
        default: 'h-11 md:h-9 px-4 py-2 text-sm md:text-[0.8125rem] md:rounded-lg',
        lg: 'h-12 md:h-10 rounded-xl px-5 text-base md:text-sm',
        icon: 'size-11 md:size-9 rounded-xl md:rounded-lg',
        'icon-sm': 'size-10 md:size-8 rounded-xl md:rounded-lg max-md:after:content-[""] max-md:after:absolute max-md:after:-inset-0.5',
        'icon-xs': 'size-9 md:size-7 rounded-xl md:rounded-lg max-md:after:content-[""] max-md:after:absolute max-md:after:-inset-1',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot.Root : 'button';
    return (
      <Comp
        ref={ref}
        data-slot="button"
        className={cn(buttonVariants({ variant, size, className }))}
        {...props}
      />
    );
  }
);
Button.displayName = 'Button';

export { buttonVariants };

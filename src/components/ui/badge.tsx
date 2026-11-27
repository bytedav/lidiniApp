import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/src/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center justify-center gap-1 whitespace-nowrap font-semibold transition-colors border border-transparent [&_svg]:size-3 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        primary: '',
        secondary: '',
        success: '',
        warning: '',
        destructive: '',
        info: '',
        outline: 'border-border text-slate-700 bg-white',
      },
      appearance: {
        solid: '',
        light: '',
        outline: 'bg-transparent',
        ghost: 'border-transparent bg-transparent',
      },
      size: {
        xs: 'min-h-[1.375rem] md:min-h-5 px-2 md:px-1.5 py-0.5 text-xs md:text-[0.6875rem] rounded-md',
        sm: 'min-h-6 md:min-h-[1.375rem] px-2.5 md:px-2 py-0.5 text-xs md:text-[0.6875rem] rounded-full',
        md: 'min-h-6 px-2.5 py-0.5 text-xs rounded-full',
      },
    },
    compoundVariants: [
      { variant: 'primary', appearance: 'solid', class: 'bg-[#1b4d3e] text-white' },
      { variant: 'primary', appearance: 'light', class: 'bg-emerald-50 text-[#164e43] border-emerald-200/80' },
      { variant: 'primary', appearance: 'outline', class: 'text-[#164e43] border-[#164e43]/30' },
      { variant: 'secondary', appearance: 'solid', class: 'bg-slate-700 text-white' },
      { variant: 'secondary', appearance: 'light', class: 'bg-slate-100 text-slate-700 border-slate-200/80' },
      { variant: 'secondary', appearance: 'outline', class: 'text-slate-600 border-slate-300' },
      { variant: 'success', appearance: 'solid', class: 'bg-emerald-600 text-white' },
      { variant: 'success', appearance: 'light', class: 'bg-emerald-100/90 text-emerald-800 border-emerald-200/80' },
      { variant: 'success', appearance: 'outline', class: 'text-emerald-700 border-emerald-300' },
      { variant: 'warning', appearance: 'solid', class: 'bg-amber-500 text-white' },
      { variant: 'warning', appearance: 'light', class: 'bg-amber-100/90 text-amber-800 border-amber-200/80' },
      { variant: 'warning', appearance: 'outline', class: 'text-amber-700 border-amber-300' },
      { variant: 'destructive', appearance: 'solid', class: 'bg-rose-600 text-white' },
      { variant: 'destructive', appearance: 'light', class: 'bg-rose-100/90 text-rose-800 border-rose-200/80' },
      { variant: 'destructive', appearance: 'outline', class: 'text-rose-700 border-rose-300' },
      { variant: 'info', appearance: 'solid', class: 'bg-sky-600 text-white' },
      { variant: 'info', appearance: 'light', class: 'bg-sky-100/90 text-sky-800 border-sky-200/80' },
      { variant: 'info', appearance: 'outline', class: 'text-sky-700 border-sky-300' },
    ],
    defaultVariants: {
      variant: 'secondary',
      appearance: 'light',
      size: 'sm',
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, appearance, size, ...props }: BadgeProps) {
  return (
    <span
      data-slot="badge"
      className={cn(badgeVariants({ variant, appearance, size }), className)}
      {...props}
    />
  );
}

export { badgeVariants };

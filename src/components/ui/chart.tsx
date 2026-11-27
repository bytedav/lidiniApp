import * as React from 'react';
import { ResponsiveContainer, Tooltip, type TooltipContentProps } from 'recharts';
import { cn } from '@/src/lib/utils';

export type ChartConfig = Record<
  string,
  {
    label?: React.ReactNode;
    color?: string;
  }
>;

interface ChartContainerProps extends React.HTMLAttributes<HTMLDivElement> {
  config?: ChartConfig;
  children: React.ReactElement;
}

export const ChartContainer: React.FC<ChartContainerProps> = ({
  config,
  className,
  children,
  style,
  ...props
}) => {
  const cssVars = React.useMemo(() => {
    const vars: Record<string, string> = {};
    if (config) {
      Object.entries(config).forEach(([key, item]) => {
        if (item.color) {
          vars[`--color-${key}`] = item.color;
        }
      });
    }
    return vars as React.CSSProperties;
  }, [config]);

  return (
    <div
      data-slot="chart"
      className={cn(
        'w-full min-w-0 text-xs [&_.recharts-cartesian-axis-tick_text]:fill-slate-400 [&_.recharts-cartesian-axis-tick_text]:text-xs md:[&_.recharts-cartesian-axis-tick_text]:text-[0.6875rem] [&_.recharts-cartesian-grid_line]:stroke-slate-100 [&_.recharts-curve.recharts-tooltip-cursor]:stroke-slate-200 [&_.recharts-rectangle.recharts-tooltip-cursor]:fill-slate-100/70 [&_.recharts-surface]:outline-none',
        className
      )}
      style={{ ...cssVars, ...style }}
      {...props}
    >
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        {children}
      </ResponsiveContainer>
    </div>
  );
};

export const ChartTooltip = Tooltip;

interface ChartTooltipContentProps
  extends Omit<Partial<TooltipContentProps<any, any>>, 'labelFormatter'> {
  hideLabel?: boolean;
  labelFormatter?: (label: any, payload: any[]) => React.ReactNode;
  valueFormatter?: (value: any, name: any, entry: any) => React.ReactNode;
  className?: string;
}

export const ChartTooltipContent: React.FC<ChartTooltipContentProps> = ({
  active,
  payload,
  label,
  hideLabel = false,
  labelFormatter,
  valueFormatter,
  className,
}) => {
  if (!active || !payload || payload.length === 0) return null;

  const list = payload as any[];
  const resolvedLabel = labelFormatter ? labelFormatter(label, list) : label;

  return (
    <div
      className={cn(
        'rounded-xl border border-slate-200/90 bg-white/95 backdrop-blur-xs px-3 py-2 shadow-lg text-xs text-slate-800 min-w-[8.5rem]',
        className
      )}
    >
      {!hideLabel && resolvedLabel !== undefined && resolvedLabel !== '' && (
        <div className="font-bold text-slate-900 mb-1.5 border-b border-slate-100 pb-1">
          {resolvedLabel}
        </div>
      )}
      <div className="space-y-1">
        {list.map((entry, idx) => {
          const itemColor =
            entry.color || entry.payload?.fill || entry.stroke || '#164e43';
          const itemName = entry.name || entry.dataKey || 'Valor';
          const formattedValue = valueFormatter
            ? valueFormatter(entry.value, itemName, entry)
            : entry.value;

          return (
            <div
              key={`${String(entry.dataKey ?? itemName)}-${idx}`}
              className="flex items-center justify-between gap-4"
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  className="w-2 h-2 rounded-xs shrink-0"
                  style={{ backgroundColor: itemColor }}
                />
                <span className="text-slate-500 truncate">{itemName}</span>
              </div>
              <span className="font-bold text-slate-900 tabular-nums shrink-0">
                {formattedValue}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

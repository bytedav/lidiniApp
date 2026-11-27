import * as React from 'react';
import { cn } from '@/src/lib/utils';

export interface TableProps extends React.HTMLAttributes<HTMLTableElement> {
  noWrapper?: boolean;
}

export const Table = React.forwardRef<HTMLTableElement, TableProps>(
  ({ className, noWrapper = false, ...props }, ref) => {
    const tableEl = (
      <table
        ref={ref}
        data-slot="table"
        className={cn('w-full caption-bottom text-left text-xs md:text-sm border-collapse', className)}
        {...props}
      />
    );
    if (noWrapper) return tableEl;
    return <div className="relative w-full overflow-x-auto">{tableEl}</div>;
  }
);
Table.displayName = 'Table';

export const TableHeader = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(({ className, ...props }, ref) => (
  <thead ref={ref} data-slot="table-header" className={cn('[&_tr]:border-b', className)} {...props} />
));
TableHeader.displayName = 'TableHeader';

export const TableBody = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(({ className, ...props }, ref) => (
  <tbody
    ref={ref}
    data-slot="table-body"
    className={cn('divide-y divide-slate-100 [&_tr:last-child]:border-0', className)}
    {...props}
  />
));
TableBody.displayName = 'TableBody';

export const TableRow = React.forwardRef<
  HTMLTableRowElement,
  React.HTMLAttributes<HTMLTableRowElement>
>(({ className, ...props }, ref) => (
  <tr
    ref={ref}
    data-slot="table-row"
    className={cn('transition-colors hover:bg-slate-50/80 data-[state=selected]:bg-[#ecfdf5]/45', className)}
    {...props}
  />
));
TableRow.displayName = 'TableRow';

export const TableHead = React.forwardRef<
  HTMLTableCellElement,
  React.ThHTMLAttributes<HTMLTableCellElement>
>(({ className, ...props }, ref) => (
  <th
    ref={ref}
    data-slot="table-head"
    className={cn(
      'py-3 px-3 md:py-2.5 md:px-4 text-left align-middle text-xs font-bold uppercase tracking-wider text-slate-500 [&:has([role=checkbox])]:pr-0',
      className
    )}
    {...props}
  />
));
TableHead.displayName = 'TableHead';

export const TableCell = React.forwardRef<
  HTMLTableCellElement,
  React.TdHTMLAttributes<HTMLTableCellElement>
>(({ className, ...props }, ref) => (
  <td
    ref={ref}
    data-slot="table-cell"
    className={cn('py-3 px-3 md:py-2.5 md:px-4 align-middle text-slate-700 [&:has([role=checkbox])]:pr-0', className)}
    {...props}
  />
));
TableCell.displayName = 'TableCell';

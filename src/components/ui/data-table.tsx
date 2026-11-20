import * as React from 'react';
import {
  createPaginatedRowModel,
  createSortedRowModel,
  flexRender,
  rowPaginationFeature,
  rowSortingFeature,
  sortFns,
  tableFeatures,
  useTable,
  type ColumnDef,
} from '@tanstack/react-table';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/src/lib/utils';
import { Button } from './button';
import { Skeleton } from './skeleton';

export interface DataTableColumnMeta {
  headerClassName?: string;
  cellClassName?: string;
}

export const lidiniDataTableFeatures = tableFeatures({
  rowSortingFeature,
  rowPaginationFeature,
  sortedRowModel: createSortedRowModel(),
  paginatedRowModel: createPaginatedRowModel(),
  sortFns,
  columnMeta: {} as DataTableColumnMeta,
});

export const lidiniSortableTableFeatures = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns,
});

export type LidiniDataTableFeatures = typeof lidiniDataTableFeatures;
export type LidiniSortableTableFeatures = typeof lidiniSortableTableFeatures;

export type LidiniColumnDef<TData extends object, TValue = unknown> = ColumnDef<
  LidiniDataTableFeatures,
  TData,
  TValue
>;

export type LidiniSortableColumnDef<TData extends object, TValue = unknown> = ColumnDef<
  LidiniSortableTableFeatures,
  TData,
  TValue
>;

export interface DataTableProps<TData extends object> {
  columns: LidiniColumnDef<TData, unknown>[];
  data: TData[];
  isLoading?: boolean;
  loadingRows?: number;
  pageSize?: number;
  emptyState?: React.ReactNode;
  onRowClick?: (row: TData) => void;
  getRowClassName?: (row: TData) => string;
  getRowId?: (row: TData, index: number) => string;
  tableClassName?: string;
  stickyHeader?: boolean;
  hidePaginationWhenSinglePage?: boolean;
}

export function DataTable<TData extends object>({
  columns,
  data,
  isLoading = false,
  loadingRows = 6,
  pageSize = 20,
  emptyState,
  onRowClick,
  getRowClassName,
  getRowId,
  tableClassName,
  stickyHeader = false,
  hidePaginationWhenSinglePage = true,
}: DataTableProps<TData>) {
  const table = useTable({
    features: lidiniDataTableFeatures,
    data,
    columns,
    getRowId,
    initialState: {
      sorting: [],
      pagination: {
        pageIndex: 0,
        pageSize,
      },
    },
  });

  React.useEffect(() => {
    if (table.state.pagination.pageSize !== pageSize) {
      table.setPageSize(pageSize);
    }
  }, [pageSize, table]);

  const rows = table.getRowModel().rows;
  const pageCount = table.getPageCount();
  const pageIndex = table.state.pagination.pageIndex;

  return (
    <div className="bg-white rounded-xl border border-slate-200/80 shadow-2xs overflow-hidden flex flex-col">
      <div className="overflow-x-auto flex-1 min-h-0">
        <table
          className={cn(
            'w-full text-left text-xs md:text-sm border-collapse tabular-nums',
            tableClassName
          )}
        >
          <thead
            className={cn(
              stickyHeader && 'sticky top-0 z-10 bg-slate-50 shadow-[0_1px_0_0_#e2e8f0]'
            )}
          >
            {table.getHeaderGroups().map((headerGroup) => (
              <tr
                key={headerGroup.id}
                className="bg-slate-50/85 border-b border-slate-100 text-xs font-bold uppercase tracking-wider text-slate-500"
              >
                {headerGroup.headers.map((header) => {
                  const meta = header.column.columnDef.meta;
                  const canSort = header.column.getCanSort();
                  const sorted = header.column.getIsSorted();
                  return (
                    <th
                      key={header.id}
                      className={cn('py-3 px-4 whitespace-nowrap', meta?.headerClassName)}
                    >
                      {header.isPlaceholder ? null : canSort ? (
                        <button
                          type="button"
                          onClick={header.column.getToggleSortingHandler()}
                          className="inline-flex items-center gap-1.5 hover:text-slate-900 transition-colors cursor-pointer select-none uppercase tracking-wider font-bold"
                        >
                          <span>
                            {flexRender(header.column.columnDef.header, header.getContext())}
                          </span>
                          {sorted === 'asc' ? (
                            <ArrowUp className="size-3.5 text-[#164e43]" />
                          ) : sorted === 'desc' ? (
                            <ArrowDown className="size-3.5 text-[#164e43]" />
                          ) : (
                            <ArrowUpDown className="size-3 opacity-40" />
                          )}
                        </button>
                      ) : (
                        flexRender(header.column.columnDef.header, header.getContext())
                      )}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody className="divide-y divide-slate-100 text-slate-700">
            {isLoading ? (
              Array.from({ length: loadingRows }).map((_, rIdx) => (
                <tr key={rIdx} aria-hidden="true">
                  {columns.map((__, cIdx) => (
                    <td key={cIdx} className="py-3.5 px-4">
                      <Skeleton className={cIdx === 0 ? 'h-4 w-36' : 'h-4 w-20'} />
                    </td>
                  ))}
                </tr>
              ))
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="py-12 px-4 text-center text-slate-400">
                  {emptyState ?? 'No hay resultados para mostrar.'}
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr
                  key={row.id}
                  onClick={onRowClick ? () => onRowClick(row.original) : undefined}
                  className={cn(
                    'transition-colors hover:bg-slate-50/80',
                    onRowClick && 'cursor-pointer',
                    getRowClassName?.(row.original)
                  )}
                >
                  {row.getAllCells().map((cell) => {
                    const meta = cell.column.columnDef.meta;
                    return (
                      <td key={cell.id} className={cn('py-3.5 px-4', meta?.cellClassName)}>
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {!isLoading && data.length > 0 && (!hidePaginationWhenSinglePage || pageCount > 1) && (
        <div className="px-4 py-2.5 border-t border-slate-100 bg-slate-50/60 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-slate-500 tabular-nums">
            Página {pageIndex + 1} de {Math.max(1, pageCount)} · {data.length} registro(s)
          </span>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => table.previousPage()}
              disabled={!table.getCanPreviousPage()}
            >
              <ChevronLeft className="size-3.5" />
              <span>Anterior</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => table.nextPage()}
              disabled={!table.getCanNextPage()}
            >
              <span>Siguiente</span>
              <ChevronRight className="size-3.5" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

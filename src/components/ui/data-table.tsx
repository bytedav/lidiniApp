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
import { useVirtualizer } from '@tanstack/react-virtual';
import { ArrowDown, ArrowUp, ArrowUpDown, Inbox } from 'lucide-react';
import { cn } from '@/src/lib/utils';
import { Button } from './button';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from './empty';
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from './pagination';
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
  virtualize?: boolean;
  virtualizeThreshold?: number;
  estimateRowHeight?: number;
  scrollContainerClassName?: string;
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
  virtualize = true,
  virtualizeThreshold = 12,
  estimateRowHeight = 52,
  scrollContainerClassName,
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

  const scrollContainerRef = React.useRef<HTMLDivElement | null>(null);
  const shouldVirtualize = virtualize && !isLoading && rows.length > virtualizeThreshold;

  const rowVirtualizer = useVirtualizer({
    count: shouldVirtualize ? rows.length : 0,
    getScrollElement: () => scrollContainerRef.current,
    estimateSize: () => estimateRowHeight,
    overscan: 8,
    getItemKey: (idx) => rows[idx]?.id ?? idx,
  });

  const virtualItems = shouldVirtualize ? rowVirtualizer.getVirtualItems() : [];
  const paddingTop =
    shouldVirtualize && virtualItems.length > 0 ? virtualItems[0].start : 0;
  const paddingBottom =
    shouldVirtualize && virtualItems.length > 0
      ? Math.max(
          0,
          rowVirtualizer.getTotalSize() - virtualItems[virtualItems.length - 1].end
        )
      : 0;
  const renderedVirtualItems = shouldVirtualize
    ? virtualItems.length > 0
      ? virtualItems
      : rows.slice(0, Math.max(12, virtualizeThreshold)).map((row, index) => ({
          index,
          key: row.id,
          start: index * estimateRowHeight,
          end: (index + 1) * estimateRowHeight,
          size: estimateRowHeight,
          lane: 0,
        }))
    : null;

  return (
    <div className="bg-white rounded-xl border border-slate-200/80 shadow-2xs overflow-hidden flex flex-col">
      <div
        ref={scrollContainerRef}
        className={cn(
          'flex-1 min-h-0',
          shouldVirtualize ? 'overflow-auto max-h-[min(70vh,42rem)]' : 'overflow-x-auto',
          scrollContainerClassName
        )}
      >
        <table
          className={cn(
            'w-full text-left text-xs md:text-sm border-collapse tabular-nums',
            tableClassName
          )}
        >
          <thead
            className={cn(
              (stickyHeader || shouldVirtualize) &&
                'sticky top-0 z-10 bg-slate-50 shadow-[0_1px_0_0_#e2e8f0]'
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
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          onClick={header.column.getToggleSortingHandler()}
                          className="-ml-2 px-2 text-xs font-bold uppercase tracking-wider text-slate-500 hover:bg-slate-200/60 hover:text-slate-900"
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
                        </Button>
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
                <td colSpan={columns.length} className="py-8 px-4">
                  {emptyState ? (
                    <div className="text-center text-slate-500">{emptyState}</div>
                  ) : (
                    <Empty className="py-6 md:py-8">
                      <EmptyHeader>
                        <EmptyMedia variant="icon">
                          <Inbox className="size-5 text-slate-400" />
                        </EmptyMedia>
                        <EmptyTitle className="text-sm font-semibold text-slate-700">
                          Sin resultados
                        </EmptyTitle>
                        <EmptyDescription className="text-xs text-slate-500">
                          No hay registros que coincidan con los criterios actuales.
                        </EmptyDescription>
                      </EmptyHeader>
                    </Empty>
                  )}
                </td>
              </tr>
            ) : renderedVirtualItems ? (
              <>
                {paddingTop > 0 && (
                  <tr aria-hidden="true" className="border-0 hover:bg-transparent">
                    <td colSpan={columns.length} style={{ height: `${paddingTop}px`, padding: 0, border: 0 }} />
                  </tr>
                )}
                {renderedVirtualItems.map((vi) => {
                  const row = rows[vi.index];
                  if (!row) return null;
                  return (
                    <tr
                      key={row.id}
                      data-index={vi.index}
                      ref={virtualItems.length > 0 ? rowVirtualizer.measureElement : undefined}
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
                  );
                })}
                {paddingBottom > 0 && (
                  <tr aria-hidden="true" className="border-0 hover:bg-transparent">
                    <td colSpan={columns.length} style={{ height: `${paddingBottom}px`, padding: 0, border: 0 }} />
                  </tr>
                )}
              </>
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
          <Pagination className="mx-0 w-auto justify-end">
            <PaginationContent>
              <PaginationItem>
                <PaginationPrevious
                  href="#prev"
                  onClick={(e) => {
                    e.preventDefault();
                    if (table.getCanPreviousPage()) table.previousPage();
                  }}
                  aria-disabled={!table.getCanPreviousPage()}
                  className={cn(
                    'h-10 md:h-7 text-xs',
                    !table.getCanPreviousPage() && 'pointer-events-none opacity-45'
                  )}
                />
              </PaginationItem>
              {Array.from({ length: pageCount }, (_, i) => i)
                .filter((i) => i === 0 || i === pageCount - 1 || Math.abs(i - pageIndex) <= 1)
                .map((i, idx, arr) => {
                  const prev = arr[idx - 1];
                  const showEllipsis = prev !== undefined && i - prev > 1;
                  return (
                    <React.Fragment key={i}>
                      {showEllipsis && (
                        <PaginationItem>
                          <PaginationEllipsis className="size-10 md:size-7" />
                        </PaginationItem>
                      )}
                      <PaginationItem>
                        <PaginationLink
                          href={`#page-${i + 1}`}
                          isActive={i === pageIndex}
                          onClick={(e) => {
                            e.preventDefault();
                            table.setPageIndex(i);
                          }}
                          className={cn(
                            'size-10 md:size-7 text-xs tabular-nums',
                            i === pageIndex &&
                              'border-[#164e43]/30 bg-[#164e43]/10 text-[#164e43] font-bold hover:bg-[#164e43]/15'
                          )}
                        >
                          {i + 1}
                        </PaginationLink>
                      </PaginationItem>
                    </React.Fragment>
                  );
                })}
              <PaginationItem>
                <PaginationNext
                  href="#next"
                  onClick={(e) => {
                    e.preventDefault();
                    if (table.getCanNextPage()) table.nextPage();
                  }}
                  aria-disabled={!table.getCanNextPage()}
                  className={cn(
                    'h-10 md:h-7 text-xs',
                    !table.getCanNextPage() && 'pointer-events-none opacity-45'
                  )}
                />
              </PaginationItem>
            </PaginationContent>
          </Pagination>
        </div>
      )}
    </div>
  );
}

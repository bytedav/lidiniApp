import React from 'react';
import { Card } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';

const FEATURED_PLACEHOLDERS = [1, 2, 3, 4];
const CATEGORY_PLACEHOLDERS = [1, 2];
const PRODUCT_PLACEHOLDERS = [1, 2, 3, 4];

export const StoreSkeleton: React.FC = () => {
  return (
    <div
      className="min-h-screen flex flex-col bg-slate-50 dark:bg-[#1b1b1b]"
      aria-busy="true"
      aria-label="Cargando catálogo"
    >
      {/* Header Skeleton matching Header.tsx */}
      <div className="w-full bg-white dark:bg-[#1b1b1b]">
        {/* 1. Cover Banner */}
        <div className="w-full max-w-[1152px] mx-auto sm:px-4">
          <Skeleton className="w-full h-28 sm:h-auto sm:aspect-[5/1] rounded-none sm:rounded-b-2xl bg-slate-200 dark:bg-neutral-800" />
        </div>

        {/* 2. Store Profile Identity Block */}
        <div className="w-full max-w-[1152px] mx-auto px-4 -mt-9 sm:-mt-14 md:-mt-16 relative z-10 pb-4">
          <div className="flex flex-col sm:flex-row items-start gap-3 sm:gap-6">
            {/* Circular Logo + Mobile Social Buttons */}
            <div className="flex items-start sm:items-center justify-between sm:justify-start gap-4 w-full sm:w-auto">
              <Skeleton className="w-20 h-20 sm:w-28 sm:h-28 md:w-32 md:h-32 aspect-square rounded-full ring-4 ring-white dark:ring-[#1b1b1b] shadow-xl shrink-0 bg-slate-200 dark:bg-neutral-700" />

              <div className="flex sm:hidden items-center gap-2 pt-12">
                <Skeleton className="size-9 rounded-full bg-slate-200 dark:bg-neutral-800" />
                <Skeleton className="size-9 rounded-full bg-slate-200 dark:bg-neutral-800" />
                <Skeleton className="size-9 rounded-full bg-slate-200 dark:bg-neutral-800" />
              </div>
            </div>

            {/* Right Identity Details */}
            <div className="min-w-0 flex-1 w-full pt-1 sm:pt-16 md:pt-18">
              <div className="flex items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                  <Skeleton className="h-6 sm:h-7 w-44 sm:w-56 rounded-lg bg-slate-200 dark:bg-neutral-700" />
                  <Skeleton className="h-5 w-20 rounded-full bg-slate-200 dark:bg-neutral-800" />
                </div>

                <div className="hidden sm:flex items-center gap-2.5 shrink-0">
                  <Skeleton className="size-10 rounded-full bg-slate-200 dark:bg-neutral-800" />
                  <Skeleton className="size-10 rounded-full bg-slate-200 dark:bg-neutral-800" />
                  <Skeleton className="size-10 rounded-full bg-slate-200 dark:bg-neutral-800" />
                </div>
              </div>

              <div className="mt-2.5 space-y-1.5">
                <Skeleton className="h-3.5 w-4/5 max-w-md rounded bg-slate-200 dark:bg-neutral-800" />
                <Skeleton className="h-3.5 w-3/5 max-w-xs rounded bg-slate-200 dark:bg-neutral-800" />
              </div>

              <div className="mt-2.5 flex items-center gap-1.5">
                <Skeleton className="size-3.5 rounded-full bg-slate-200 dark:bg-neutral-800" />
                <Skeleton className="h-3 w-36 rounded bg-slate-200 dark:bg-neutral-800" />
              </div>
            </div>
          </div>
        </div>

        {/* 3. Announcement Bar Placeholder */}
        <div className="w-full max-w-[1152px] mx-auto sm:px-4">
          <Skeleton className="h-9 w-full rounded-none sm:rounded-t-xl bg-slate-100 dark:bg-neutral-800/60" />
        </div>
      </div>

      {/* SearchBar Skeleton matching SearchBar.tsx */}
      <div className="w-full bg-white/95 dark:bg-[#1b1b1b]/95">
        <div className="w-full max-w-[1152px] mx-auto px-0 sm:px-4 pb-2.5">
          <div className="flex items-center h-11 sm:h-12 bg-slate-100/80 dark:bg-[#262626] border-y sm:border border-x-0 sm:border-x border-slate-200/80 dark:border-neutral-700/80 rounded-none sm:rounded-b-xl px-4 gap-3">
            <div className="w-1/2 sm:w-40 flex items-center justify-between gap-2">
              <Skeleton className="h-4 w-24 rounded bg-slate-200 dark:bg-neutral-700" />
              <Skeleton className="size-4 rounded bg-slate-200 dark:bg-neutral-700 shrink-0" />
            </div>

            <Separator orientation="vertical" className="h-5 bg-slate-300 dark:bg-neutral-700 shrink-0" />

            <div className="flex-1 flex items-center gap-2.5 pl-1">
              <Skeleton className="size-4 rounded-full bg-slate-200 dark:bg-neutral-700 shrink-0" />
              <Skeleton className="h-4 w-32 sm:w-48 rounded bg-slate-200 dark:bg-neutral-700" />
            </div>
          </div>
        </div>
      </div>

      {/* CatalogView Skeleton matching CatalogView.tsx */}
      <main className="flex-1 w-full max-w-[1152px] mx-auto px-4 py-6 space-y-7">
        {/* Destacado Carousel Strip */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <Skeleton className="h-6 w-28 rounded-md bg-slate-200 dark:bg-neutral-800" />
            <div className="hidden sm:flex items-center gap-1.5">
              <Skeleton className="size-8 rounded-full bg-slate-200 dark:bg-neutral-800" />
              <Skeleton className="size-8 rounded-full bg-slate-200 dark:bg-neutral-800" />
            </div>
          </div>

          <div className="flex gap-3 overflow-hidden -mx-4 px-4 sm:mx-0 sm:px-0">
            {FEATURED_PLACEHOLDERS.map((idx) => (
              <Card
                key={`featured-skel-${idx}`}
                className="w-[260px] sm:w-[290px] shrink-0 rounded-xl p-3 flex-row items-center gap-3 bg-white dark:bg-[#242424] border border-slate-200 dark:border-neutral-700/70 ring-0 shadow-none"
              >
                <Skeleton className="w-20 h-20 rounded-lg shrink-0 bg-slate-200 dark:bg-neutral-700" />
                <div className="flex-1 min-w-0 space-y-2">
                  <Skeleton className="h-4 w-4/5 rounded bg-slate-200 dark:bg-neutral-700" />
                  <Skeleton className="h-3 w-full rounded bg-slate-100 dark:bg-neutral-800" />
                  <Skeleton className="h-4 w-16 rounded bg-slate-200 dark:bg-neutral-700" />
                </div>
              </Card>
            ))}
          </div>
        </section>

        {/* Category Accordions */}
        <div className="space-y-3 -mx-4 sm:mx-0">
          {CATEGORY_PLACEHOLDERS.map((catIdx) => (
            <div
              key={`cat-skel-${catIdx}`}
              className="bg-white dark:bg-[#242424] rounded-none sm:rounded-xl border-y sm:border border-x-0 sm:border-x border-slate-200 dark:border-neutral-700/70 overflow-hidden shadow-xs"
            >
              <div className="px-4 sm:px-5 py-5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Skeleton className="w-8 h-8 rounded-lg bg-slate-200 dark:bg-neutral-800 shrink-0" />
                  <Skeleton className="h-5 w-36 sm:w-44 rounded bg-slate-200 dark:bg-neutral-700" />
                </div>
                <Skeleton className="size-5 rounded bg-slate-200 dark:bg-neutral-800 shrink-0" />
              </div>

              <div className="border-t border-slate-100 dark:border-neutral-700/70 py-3 px-4 sm:p-3">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {PRODUCT_PLACEHOLDERS.map((prodIdx) => (
                    <Card
                      key={`prod-skel-${catIdx}-${prodIdx}`}
                      className="rounded-xl p-3 flex-row items-center justify-between gap-3.5 bg-white dark:bg-[#242424] sm:bg-slate-50 sm:dark:bg-[#1e1e1e] border border-slate-200 dark:border-neutral-700/70 ring-0 shadow-none"
                    >
                      <div className="flex-1 min-w-0 space-y-2">
                        <Skeleton className="h-4 w-3/4 max-w-[190px] rounded bg-slate-200 dark:bg-neutral-700" />
                        <Skeleton className="h-3 w-full max-w-[250px] rounded bg-slate-100 dark:bg-neutral-800" />
                        <Skeleton className="h-3 w-2/3 max-w-[160px] rounded bg-slate-100 dark:bg-neutral-800" />
                        <Skeleton className="h-4 w-20 rounded bg-slate-200 dark:bg-neutral-700" />
                      </div>
                      <Skeleton className="w-20 h-20 sm:w-24 sm:h-24 rounded-lg shrink-0 bg-slate-200 dark:bg-neutral-700" />
                    </Card>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
};

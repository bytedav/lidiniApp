import React from 'react';
import { Skeleton } from './ui/skeleton';

export { Skeleton };

export const DashboardShellSkeleton: React.FC = () => (
  <div
    aria-busy="true"
    aria-label="Cargando panel"
    className="min-h-screen flex flex-col md:flex-row bg-background text-slate-900"
  >
    {/* Desktop Sidebar Skeleton */}
    <aside className="hidden md:flex md:w-[228px] shrink-0 flex-col bg-background border-r border-slate-200/70 p-3 justify-between">
      <div className="space-y-4">
        <div className="flex items-center justify-between px-1.5 pt-1">
          <div className="flex items-center gap-2">
            <Skeleton className="w-6 h-6 rounded-md bg-emerald-200/70" />
            <Skeleton className="w-16 h-4 rounded-md" />
          </div>
          <div className="flex items-center gap-1.5">
            <Skeleton className="w-6 h-6 rounded-md" />
            <Skeleton className="w-6 h-6 rounded-md" />
          </div>
        </div>

        <Skeleton className="w-full h-9 rounded-xl bg-white border border-slate-200/70" />

        <div className="space-y-1.5 pt-1">
          <Skeleton className="w-full h-8 rounded-xl bg-emerald-100/70" />
          <Skeleton className="w-full h-8 rounded-xl" />
          <Skeleton className="w-full h-8 rounded-xl" />
          <Skeleton className="w-full h-8 rounded-xl" />
        </div>

        <div className="space-y-1.5 pt-3 border-t border-slate-200/70">
          <Skeleton className="w-16 h-2.5 rounded mb-2" />
          <Skeleton className="w-full h-8 rounded-xl" />
          <Skeleton className="w-full h-8 rounded-xl" />
        </div>

        <div className="space-y-1.5 pt-3 border-t border-slate-200/70">
          <Skeleton className="w-20 h-2.5 rounded mb-2" />
          <Skeleton className="w-full h-8 rounded-xl" />
          <Skeleton className="w-full h-8 rounded-xl" />
          <Skeleton className="w-full h-8 rounded-xl" />
        </div>
      </div>

      <div className="pt-3 border-t border-slate-200/70 flex items-center gap-2.5 px-1">
        <Skeleton className="w-8 h-8 rounded-full shrink-0" />
        <div className="flex-1 space-y-1.5">
          <Skeleton className="w-20 h-3 rounded" />
          <Skeleton className="w-14 h-2.5 rounded" />
        </div>
      </div>
    </aside>

    {/* Mobile Top Bar Skeleton */}
    <div className="md:hidden sticky top-0 z-20 h-12 bg-white/95 border-b border-slate-200/70 px-3.5 flex items-center justify-between shrink-0">
      <div className="flex items-center gap-2">
        <Skeleton className="w-6 h-6 rounded-md bg-emerald-200/70" />
        <Skeleton className="w-16 h-4 rounded-md" />
      </div>
      <div className="flex items-center gap-2">
        <Skeleton className="w-24 h-7 rounded-full" />
        <Skeleton className="w-7 h-7 rounded-full" />
      </div>
    </div>

    {/* Main Content Skeleton */}
    <main className="flex-1 min-w-0 px-3 sm:px-4 lg:px-5 pt-2.5 pb-14 md:pb-4 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="space-y-1.5">
          <Skeleton className="w-40 h-7 rounded-lg" />
          <Skeleton className="w-64 h-3.5 rounded" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="w-24 h-8 rounded-xl" />
          <Skeleton className="w-28 h-8 rounded-xl bg-emerald-200/60" />
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="bg-white rounded-2xl border border-slate-200/80 p-3 space-y-2 shadow-2xs"
          >
            <Skeleton className="w-20 h-3 rounded" />
            <Skeleton className="w-28 h-7 rounded-lg" />
            <Skeleton className="w-16 h-2.5 rounded" />
          </div>
        ))}
      </div>

      <div className="bg-white rounded-2xl border border-slate-200/80 p-3 sm:p-4 space-y-2.5 shadow-2xs">
        <div className="flex items-center justify-between gap-3 pb-2.5 border-b border-slate-100">
          <Skeleton className="w-48 h-8 rounded-xl" />
          <div className="flex items-center gap-2">
            <Skeleton className="w-20 h-8 rounded-xl" />
            <Skeleton className="w-20 h-8 rounded-xl" />
          </div>
        </div>
        {[0, 1, 2, 3, 4].map((row) => (
          <div key={row} className="flex items-center justify-between gap-3 py-1.5">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <Skeleton className="w-9 h-9 rounded-xl shrink-0" />
              <div className="space-y-1.5 flex-1 max-w-xs">
                <Skeleton className="w-3/4 h-3.5 rounded" />
                <Skeleton className="w-1/2 h-3 rounded" />
              </div>
            </div>
            <Skeleton className="hidden sm:block w-20 h-6 rounded-full" />
            <Skeleton className="w-16 h-4 rounded" />
          </div>
        ))}
      </div>
    </main>

    {/* Mobile Bottom Capsule Skeleton */}
    <div className="md:hidden fixed bottom-3 inset-x-4 z-20 h-14 rounded-full bg-white/95 border border-slate-200/80 shadow-lg px-4 flex items-center justify-around">
      {[0, 1, 2, 3].map((i) => (
        <Skeleton key={i} className="w-10 h-8 rounded-full" />
      ))}
    </div>
  </div>
);

export const AdminShellSkeleton: React.FC = () => (
  <div
    aria-busy="true"
    aria-label="Cargando panel administrativo"
    className="min-h-screen bg-background flex flex-col"
  >
    <header className="bg-white border-b border-slate-200/80 px-3 sm:px-4 h-12 flex items-center justify-between">
      <div className="flex items-center gap-2.5">
        <Skeleton className="w-24 h-6 rounded-md bg-emerald-200/70" />
        <Skeleton className="w-16 h-5 rounded-full" />
      </div>
      <div className="flex items-center gap-2">
        <Skeleton className="w-24 h-8 rounded-lg" />
        <Skeleton className="w-8 h-8 rounded-full" />
      </div>
    </header>

    <div className="max-w-[1480px] w-full mx-auto px-3 sm:px-4 py-2.5 space-y-2.5">
      <div className="flex items-center gap-2 overflow-hidden">
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="w-24 h-8 rounded-xl shrink-0" />
        ))}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="bg-white rounded-xl border border-slate-200/80 p-3 space-y-1.5">
            <Skeleton className="w-24 h-3 rounded" />
            <Skeleton className="w-20 h-7 rounded-lg" />
          </div>
        ))}
      </div>

      <div className="bg-white rounded-xl border border-slate-200/80 p-3 space-y-2.5">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="flex items-center justify-between gap-3 py-1.5 border-b border-slate-100 last:border-b-0">
            <div className="flex items-center gap-2.5 flex-1">
              <Skeleton className="w-8 h-8 rounded-lg shrink-0" />
              <div className="space-y-1.5 flex-1 max-w-sm">
                <Skeleton className="w-2/3 h-3.5 rounded" />
                <Skeleton className="w-1/3 h-3 rounded" />
              </div>
            </div>
            <Skeleton className="w-20 h-6 rounded-full" />
            <Skeleton className="w-16 h-7 rounded-lg" />
          </div>
        ))}
      </div>
    </div>
  </div>
);

export const ChatbotSplitSkeleton: React.FC = () => (
  <div
    aria-busy="true"
    aria-label="Cargando conversaciones"
    className="flex-1 min-h-0 flex bg-white border-t border-slate-200/70 overflow-hidden"
  >
    {/* Left Conversation List Skeleton */}
    <div className="w-full md:w-[340px] lg:w-[360px] shrink-0 border-r border-slate-200/80 flex flex-col p-3.5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <Skeleton className="w-36 h-6 rounded-lg" />
        <Skeleton className="w-8 h-8 rounded-xl" />
      </div>
      <Skeleton className="w-full h-9 rounded-xl" />
      <div className="flex items-center gap-1.5">
        <Skeleton className="w-16 h-7 rounded-full" />
        <Skeleton className="w-24 h-7 rounded-full" />
        <Skeleton className="w-16 h-7 rounded-full" />
      </div>
      <div className="space-y-2.5 pt-1">
        {[0, 1, 2, 3, 4, 5, 6].map((i) => (
          <div key={i} className="flex items-center gap-3 p-2 rounded-xl border border-slate-100">
            <Skeleton className="w-10 h-10 rounded-full shrink-0" />
            <div className="flex-1 min-w-0 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Skeleton className="w-28 h-3.5 rounded" />
                <Skeleton className="w-10 h-3 rounded" />
              </div>
              <Skeleton className="w-4/5 h-3 rounded" />
            </div>
          </div>
        ))}
      </div>
    </div>

    {/* Right Thread Pane Skeleton */}
    <div className="hidden md:flex flex-1 flex-col bg-background justify-between p-3.5">
      <div className="bg-white rounded-2xl border border-slate-200/70 p-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Skeleton className="w-9 h-9 rounded-full" />
          <div className="space-y-1.5">
            <Skeleton className="w-32 h-3.5 rounded" />
            <Skeleton className="w-20 h-3 rounded" />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="w-24 h-8 rounded-xl" />
          <Skeleton className="w-8 h-8 rounded-xl" />
        </div>
      </div>

      <div className="flex-1 py-3 space-y-2.5 overflow-hidden">
        <Skeleton className="w-60 h-12 rounded-2xl bg-white border border-slate-200/70" />
        <Skeleton className="w-72 h-14 rounded-2xl ml-auto bg-emerald-100/70" />
        <Skeleton className="w-52 h-10 rounded-2xl bg-white border border-slate-200/70" />
        <Skeleton className="w-64 h-16 rounded-2xl ml-auto bg-emerald-100/70" />
      </div>

      <div className="bg-white rounded-2xl border border-slate-200/80 p-3 flex items-center gap-2.5">
        <Skeleton className="w-8 h-8 rounded-xl shrink-0" />
        <Skeleton className="flex-1 h-9 rounded-xl" />
        <Skeleton className="w-9 h-9 rounded-xl bg-emerald-200/60 shrink-0" />
      </div>
    </div>
  </div>
);

export const TableRowsSkeleton: React.FC<{ rows?: number; cols: number }> = ({
  rows = 5,
  cols,
}) => (
  <>
    {Array.from({ length: rows }).map((_, rIdx) => (
      <tr key={rIdx} aria-hidden="true">
        {Array.from({ length: cols }).map((__, cIdx) => (
          <td key={cIdx} className="py-2.5 px-4">
            {cIdx === 0 ? (
              <div className="flex items-center gap-2.5">
                <Skeleton className="w-8 h-8 rounded-lg shrink-0" />
                <div className="space-y-1.5 flex-1">
                  <Skeleton className="w-32 h-3.5 rounded" />
                  <Skeleton className="w-20 h-2.5 rounded" />
                </div>
              </div>
            ) : cIdx === cols - 1 ? (
              <Skeleton className="w-14 h-6 rounded-lg ml-auto" />
            ) : (
              <Skeleton className="w-20 h-4 rounded" />
            )}
          </td>
        ))}
      </tr>
    ))}
  </>
);

export const TabContentSkeleton: React.FC<{ fullPage?: boolean }> = ({ fullPage = false }) => (
  <div
    aria-busy="true"
    aria-label="Cargando contenido"
    className={
      fullPage
        ? 'min-h-screen bg-background px-3 sm:px-4 py-2.5 space-y-3'
        : 'flex-1 min-w-0 px-3 sm:px-4 pt-2 pb-14 md:pb-3 space-y-3'
    }
  >
    <div className="flex items-center justify-between gap-3">
      <div className="space-y-1.5">
        <Skeleton className="w-40 h-7 rounded-lg" />
        <Skeleton className="w-64 h-3.5 rounded" />
      </div>
      <div className="flex items-center gap-2">
        <Skeleton className="w-24 h-8 rounded-xl" />
        <Skeleton className="w-28 h-8 rounded-xl bg-emerald-200/60" />
      </div>
    </div>

    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
      {[0, 1, 2, 3].map((i) => (
        <div
          key={i}
          className="bg-white rounded-2xl border border-slate-200/80 p-3 space-y-2 shadow-2xs"
        >
          <Skeleton className="w-20 h-3 rounded" />
          <Skeleton className="w-28 h-7 rounded-lg" />
          <Skeleton className="w-16 h-2.5 rounded" />
        </div>
      ))}
    </div>

    <div className="bg-white rounded-2xl border border-slate-200/80 p-3 sm:p-4 space-y-2.5 shadow-2xs">
      <div className="flex items-center justify-between gap-3 pb-2.5 border-b border-slate-100">
        <Skeleton className="w-48 h-8 rounded-xl" />
        <div className="flex items-center gap-2">
          <Skeleton className="w-20 h-8 rounded-xl" />
          <Skeleton className="w-20 h-8 rounded-xl" />
        </div>
      </div>
      {[0, 1, 2, 3, 4].map((row) => (
        <div key={row} className="flex items-center justify-between gap-3 py-1.5">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <Skeleton className="w-9 h-9 rounded-xl shrink-0" />
            <div className="space-y-1.5 flex-1 max-w-xs">
              <Skeleton className="w-3/4 h-3.5 rounded" />
              <Skeleton className="w-1/2 h-3 rounded" />
            </div>
          </div>
          <Skeleton className="hidden sm:block w-20 h-6 rounded-full" />
          <Skeleton className="w-16 h-4 rounded" />
        </div>
      ))}
    </div>
  </div>
);

export const OrdersSplitSkeleton: React.FC = () => (
  <div aria-busy="true" aria-label="Cargando pedidos" className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2">
        <Skeleton className="w-28 h-9 rounded-xl" />
        <Skeleton className="w-28 h-9 rounded-xl" />
        <Skeleton className="w-24 h-9 rounded-xl hidden sm:block" />
      </div>
      <div className="flex items-center gap-2">
        <Skeleton className="w-44 h-9 rounded-xl" />
        <Skeleton className="w-28 h-9 rounded-xl bg-emerald-200/60" />
      </div>
    </div>
    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
      <div className="h-9 bg-slate-50 border-b border-slate-200 px-3 flex items-center gap-4">
        <Skeleton className="w-4 h-4 rounded" />
        <Skeleton className="w-20 h-3 rounded" />
        <Skeleton className="w-28 h-3 rounded" />
        <Skeleton className="w-24 h-3 rounded hidden md:block" />
        <Skeleton className="w-20 h-3 rounded ml-auto" />
      </div>
      <div className="divide-y divide-slate-100">
        {[0, 1, 2, 3, 4, 5, 6].map((i) => (
          <div key={i} className="px-4 py-2.5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <Skeleton className="w-4 h-4 rounded shrink-0" />
              <Skeleton className="w-9 h-9 rounded-lg shrink-0" />
              <div className="space-y-1.5 flex-1 max-w-xs">
                <Skeleton className="w-36 h-3.5 rounded" />
                <Skeleton className="w-24 h-2.5 rounded" />
              </div>
            </div>
            <Skeleton className="hidden sm:block w-24 h-6 rounded-full" />
            <Skeleton className="w-20 h-4 rounded" />
          </div>
        ))}
      </div>
    </div>
  </div>
);

export const ProductsTableSkeleton: React.FC = () => (
  <div aria-busy="true" aria-label="Cargando productos" className="px-3.5 sm:px-5 pt-2.5 pb-3 space-y-3">
    <div className="flex items-center justify-between gap-3">
      <div className="flex items-center gap-2">
        <Skeleton className="w-32 h-7 rounded-lg" />
        <Skeleton className="w-10 h-6 rounded-full" />
      </div>
      <div className="flex items-center gap-2">
        <Skeleton className="w-24 h-9 rounded-xl hidden sm:block" />
        <Skeleton className="w-32 h-9 rounded-xl bg-emerald-200/60" />
      </div>
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <Skeleton className="flex-1 min-w-[200px] h-10 rounded-xl" />
      <Skeleton className="w-28 h-10 rounded-xl" />
      <Skeleton className="w-28 h-10 rounded-xl hidden sm:block" />
    </div>
    <div className="bg-white rounded-2xl border border-slate-200/90 divide-y divide-slate-100 overflow-hidden">
      {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
        <div key={i} className="px-4 py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <Skeleton className="w-4 h-4 rounded shrink-0" />
            <Skeleton className="w-11 h-11 rounded-xl shrink-0" />
            <div className="space-y-1.5 flex-1 max-w-xs">
              <Skeleton className="w-44 h-3.5 rounded" />
              <Skeleton className="w-24 h-2.5 rounded" />
            </div>
          </div>
          <Skeleton className="hidden sm:block w-24 h-6 rounded-full" />
          <Skeleton className="w-16 h-4 rounded" />
        </div>
      ))}
    </div>
  </div>
);

export const ContactsTableSkeleton: React.FC = () => (
  <div aria-busy="true" aria-label="Cargando contactos" className="px-3.5 sm:px-5 pt-2.5 pb-3 space-y-3">
    <div className="flex items-center justify-between gap-3">
      <div className="space-y-1.5">
        <Skeleton className="w-36 h-7 rounded-lg" />
        <Skeleton className="w-56 h-3.5 rounded" />
      </div>
      <div className="flex items-center gap-2">
        <Skeleton className="w-24 h-9 rounded-xl hidden sm:block" />
        <Skeleton className="w-32 h-9 rounded-xl bg-emerald-200/60" />
      </div>
    </div>
    <div className="bg-white rounded-2xl border border-slate-200/80 divide-y divide-slate-100 overflow-hidden">
      {[0, 1, 2, 3, 4, 5, 6].map((i) => (
        <div key={i} className="px-4 py-2.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <Skeleton className="w-4 h-4 rounded shrink-0" />
            <div className="space-y-1.5 flex-1 max-w-xs">
              <Skeleton className="w-40 h-3.5 rounded" />
              <Skeleton className="w-28 h-2.5 rounded" />
            </div>
          </div>
          <Skeleton className="hidden sm:block w-20 h-6 rounded-full" />
          <Skeleton className="w-16 h-4 rounded" />
        </div>
      ))}
    </div>
  </div>
);

export const CajaPosSkeleton: React.FC = () => (
  <div aria-busy="true" aria-label="Cargando Caja" className="min-h-[100dvh] flex flex-col lg:flex-row bg-background">
    <div className="flex-1 px-3 sm:px-4 py-2.5 space-y-2.5">
      <div className="flex items-center justify-between gap-3">
        <Skeleton className="w-28 h-8 rounded-lg" />
        <Skeleton className="w-48 h-8 rounded-xl" />
      </div>
      <Skeleton className="w-full h-10 rounded-xl" />
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-2.5">
        {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => (
          <div key={i} className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
            <Skeleton className="w-full aspect-[4/3] rounded-none" />
            <div className="p-2.5 space-y-1.5">
              <Skeleton className="w-4/5 h-3.5 rounded" />
              <Skeleton className="w-1/2 h-3 rounded" />
            </div>
          </div>
        ))}
      </div>
    </div>
    <div className="hidden lg:flex w-[390px] border-l border-slate-200/80 bg-white p-3.5 flex-col justify-between">
      <div className="space-y-2.5">
        <Skeleton className="w-36 h-6 rounded-lg" />
        <Skeleton className="w-full h-24 rounded-xl" />
        <Skeleton className="w-full h-24 rounded-xl" />
      </div>
      <Skeleton className="w-full h-10 rounded-xl bg-emerald-200/60" />
    </div>
  </div>
);

export const SettingsFormSkeleton: React.FC = () => (
  <div aria-busy="true" aria-label="Cargando configuración" className="w-full max-w-[1480px] mx-auto px-3 sm:px-4 py-2.5 space-y-3">
    <div className="flex items-center justify-between gap-3">
      <div className="space-y-1.5">
        <Skeleton className="w-44 h-7 rounded-lg" />
        <Skeleton className="w-72 h-3.5 rounded" />
      </div>
      <Skeleton className="w-28 h-8 rounded-xl bg-emerald-200/60" />
    </div>
    <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 sm:p-4 space-y-3">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="space-y-1.5">
          <Skeleton className="w-32 h-3.5 rounded" />
          <Skeleton className="w-full h-9 rounded-xl" />
        </div>
      ))}
    </div>
  </div>
);

export const AuthScreenSkeleton: React.FC = () => (
  <div aria-busy="true" aria-label="Cargando" className="min-h-screen bg-background flex items-center justify-center p-3">
    <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 space-y-3.5">
      <div className="flex items-center gap-2">
        <Skeleton className="w-7 h-7 rounded-lg bg-emerald-200/70" />
        <Skeleton className="w-20 h-5 rounded-md" />
      </div>
      <div className="space-y-1.5">
        <Skeleton className="w-48 h-7 rounded-lg" />
        <Skeleton className="w-64 h-3.5 rounded" />
      </div>
      <div className="space-y-2.5 pt-1">
        <Skeleton className="w-full h-10 rounded-xl" />
        <Skeleton className="w-full h-10 rounded-xl" />
        <Skeleton className="w-full h-10 rounded-xl bg-emerald-200/60" />
      </div>
    </div>
  </div>
);


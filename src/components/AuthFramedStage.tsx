import React from 'react';

export const LidiniBrandHeader: React.FC<{ topRightAction?: React.ReactNode }> = ({
  topRightAction,
}) => (
  <header className="relative w-full h-12 sm:h-14 px-3.5 sm:px-5 flex items-center justify-center shrink-0">
    <div className="inline-flex items-center gap-2 select-none">
      <svg
        width={24}
        height={24}
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="w-6 h-6 text-[#164e43]"
      >
        <path
          d="M5 14V11C5 9.89543 5.89543 9 7 9H25C26.1046 9 27 9.89543 27 11V14C27 15.6569 25.6569 17 24 17C22.3431 17 21 15.6569 21 14C21 15.6569 19.6569 17 18 17C16.3431 17 15 15.6569 15 14C15 15.6569 13.6569 17 12 17C10.3431 17 9 15.6569 9 14C9 15.6569 7.65685 17 6 17C4.34315 17 5 15.6569 5 14Z"
          fill="currentColor"
        />
        <path
          d="M7 17V24C7 25.1046 7.89543 26 9 26H23C24.1046 26 25 25.1046 25 24V17"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <path d="M13 26V20H19V26" fill="currentColor" />
      </svg>
      <span className="text-[1.1875rem] font-black tracking-tight text-slate-900">lidini</span>
    </div>

    {topRightAction && (
      <div className="absolute right-3.5 sm:right-5 top-1/2 -translate-y-1/2 flex items-center">
        {topRightAction}
      </div>
    )}
  </header>
);

export const AuthFramedStage: React.FC<{
  children: React.ReactNode;
  topRightAction?: React.ReactNode;
}> = ({ children, topRightAction }) => (
  <main className="min-h-dvh flex-1 bg-background flex flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
    <LidiniBrandHeader topRightAction={topRightAction} />

    <div className="flex-1 flex flex-col px-3 sm:px-5">
      <section className="relative flex-1 rounded-2xl sm:rounded-3xl bg-[#090d0c] overflow-hidden flex items-center justify-center px-3 py-6 sm:p-6">
        {/* Ambient forest-emerald top glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_75%_52%_at_50%_0%,rgba(22,78,67,0.62),transparent_72%)]"
        />
        <div className="relative z-10 w-full flex justify-center">{children}</div>
      </section>
    </div>

    <footer className="py-2.5 px-4 text-center text-xs text-slate-400 shrink-0">
      © {new Date().getFullYear()} LIDINI · Gestión de tiendas y ventas
    </footer>
  </main>
);

export const GoogleLogoIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path
      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"
      fill="#4285F4"
    />
    <path
      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      fill="#34A853"
    />
    <path
      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      fill="#FBBC05"
    />
    <path
      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      fill="#EA4335"
    />
  </svg>
);

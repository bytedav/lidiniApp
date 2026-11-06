import React, { useState } from 'react';

interface LoginViewProps {
  onSuccess: (shopSlug: string) => void;
  onGoToRegister: () => void;
}

export const LoginView: React.FC<LoginViewProps> = ({
  onSuccess,
  onGoToRegister,
}) => {
  const [storeSlug, setStoreSlug] = useState('micomercio');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSuccess(storeSlug || 'demon1');
  };

  return (
    <div className="min-h-screen bg-[#183329] flex flex-col justify-center items-center px-4 relative overflow-hidden">
      {/* Decorative overlapping geometric circles above card */}
      <div className="flex items-center justify-center -space-x-4 mb-4 opacity-90">
        <div className="w-16 h-16 rounded-full border border-emerald-400/40" />
        <div className="w-16 h-16 rounded-full bg-white shadow-lg z-10" />
        <div className="w-16 h-16 rounded-full border border-emerald-400/40" />
        <div className="w-16 h-16 rounded-full border border-emerald-400/40" />
      </div>

      {/* Main card */}
      <div className="w-full max-w-md bg-white rounded-xl shadow-2xl p-8 relative z-20">
        <h2 className="text-2xl font-bold text-slate-900 mb-6 text-left">
          Ingresa a tu cuenta
        </h2>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="flex rounded-md overflow-hidden bg-[#edf2f7] border border-transparent focus-within:border-slate-300 focus-within:bg-white transition-all">
            <span className="inline-flex items-center px-4 text-sm text-slate-500 bg-slate-200/60 font-medium">
              lidini.app/
            </span>
            <input
              type="text"
              value={storeSlug}
              onChange={(e) => setStoreSlug(e.target.value)}
              className="w-full px-3 py-3 text-sm text-slate-900 bg-transparent outline-none"
              placeholder="micomercio"
              required
            />
          </div>

          <button
            type="submit"
            className="w-full py-3 bg-[#1b4d3e] hover:bg-[#164034] text-white font-bold text-sm rounded-md transition-colors shadow-sm cursor-pointer"
          >
            Inicia sesión
          </button>

          <div className="text-center pt-3">
            <button
              type="button"
              onClick={onGoToRegister}
              className="text-xs text-slate-700 hover:text-slate-900 transition-colors font-medium cursor-pointer"
            >
              ¿No tienes cuenta? <span className="font-bold underline">¡Creala gratis!</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

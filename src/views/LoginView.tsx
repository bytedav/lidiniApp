import React, { useState } from 'react';
import { IoEyeOffOutline, IoEyeOutline } from 'react-icons/io5';
import { validateLoginCredentials, sendPasswordResetEmail } from '../services/storeService';

interface LoginViewProps {
  onSuccess: (shopSlug: string) => void;
  onNavigateToSignup?: () => void;
}

export const LoginView: React.FC<LoginViewProps> = ({
  onSuccess,
  onNavigateToSignup,
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [forgotEmailSent, setForgotEmailSent] = useState(false);
  const [forgotEmailError, setForgotEmailError] = useState<string | null>(null);
  const [isSendingReset, setIsSendingReset] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setErrorMessage(null);

    const result = await validateLoginCredentials(email, password);

    if (result.success && result.slug) {
      onSuccess(result.slug);
    } else {
      setErrorMessage(result.error || 'Credenciales incorrectas.');
    }
    setIsLoading(false);
  };

  const initialLetter = email ? email.charAt(0).toUpperCase() : 'L';

  return (
    <main className="min-h-screen flex-1 bg-[#eff5f2] flex flex-col justify-center items-center px-4 py-16 sm:py-20 relative">
      {/* Forgot Password Modal */}
      {showForgotModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-sm w-full p-6 text-slate-800 space-y-4 border border-slate-100">
            <h3 className="text-xl sm:text-2xl font-bold text-slate-900">
              Recuperar contraseña
            </h3>
            <p className="text-base text-slate-600 leading-relaxed">
              Ingresa el correo electrónico asociado a tu cuenta para enviarte un enlace de recuperación.
            </p>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3.5 py-2.5 text-base bg-[#edf2fa] rounded-lg border border-slate-300 outline-none focus:border-[#1e5144]"
              placeholder="tu@email.com"
            />
            {forgotEmailSent && (
              <p className="text-sm sm:text-base text-emerald-700 font-semibold bg-emerald-50 p-2.5 rounded">
                ✓ Se ha enviado el correo de recuperación. Revisa tu bandeja de entrada.
              </p>
            )}
            {forgotEmailError && (
              <p className="text-sm sm:text-base text-red-700 font-medium bg-red-50 p-2.5 rounded">
                {forgotEmailError}
              </p>
            )}
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => {
                  setShowForgotModal(false);
                  setForgotEmailSent(false);
                  setForgotEmailError(null);
                }}
                className="px-4 py-2 text-base font-semibold text-slate-600 hover:text-slate-800 cursor-pointer"
              >
                Cerrar
              </button>
              <button
                type="button"
                disabled={isSendingReset}
                onClick={async () => {
                  setIsSendingReset(true);
                  setForgotEmailError(null);
                  const res = await sendPasswordResetEmail(email);
                  setIsSendingReset(false);
                  if (res.success) {
                    setForgotEmailSent(true);
                  } else {
                    setForgotEmailError(res.error || 'Error enviando enlace.');
                  }
                }}
                className="px-5 py-2 text-base font-bold text-white bg-[#1e5144] hover:bg-[#163f35] rounded-lg transition-colors cursor-pointer disabled:opacity-60"
              >
                {isSendingReset ? 'Enviando...' : 'Enviar enlace'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Login Card */}
      <div className="w-full max-w-[390px] bg-white rounded-2xl shadow-[0_4px_25px_rgba(0,0,0,0.06)] p-7 pt-16 relative">
        {/* Top overlapping circular avatar */}
        <div className="w-24 h-24 rounded-full bg-[#1e5144] text-white flex items-center justify-center text-3xl font-light absolute -top-12 left-1/2 -translate-x-1/2 shadow-sm">
          {initialLetter}
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          {errorMessage && (
            <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg font-medium text-center">
              {errorMessage}
            </div>
          )}

          {/* E-mail field */}
          <div>
            <label className="block text-base font-semibold text-slate-800 mb-1.5">
              E-mail
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (errorMessage) setErrorMessage(null);
              }}
              className="w-full px-3.5 py-3 rounded-lg bg-[#edf2fa] border border-[#3b5998]/40 focus:border-[#1e5144] focus:bg-white text-base text-slate-900 outline-none transition-all font-normal"
              placeholder="tu@email.com"
              required
            />
          </div>

          {/* Password field */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-base font-semibold text-slate-800">
                Contraseña
              </label>
              <button
                type="button"
                onClick={() => setShowForgotModal(true)}
                className="text-sm sm:text-base text-[#1e5144] hover:underline font-medium cursor-pointer"
              >
                Recuperar contraseña
              </button>
            </div>
            <div className="relative flex items-center">
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                className="w-full px-3.5 py-3 rounded-lg bg-[#edf2fa] border border-transparent focus:border-[#1e5144] focus:bg-white text-base text-slate-900 outline-none transition-all pr-11 font-normal"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 text-slate-800 hover:text-slate-950 p-1 cursor-pointer"
                title={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
              >
                {showPassword ? (
                  <IoEyeOutline className="w-5 h-5 text-slate-800" />
                ) : (
                  <IoEyeOffOutline className="w-5 h-5 text-slate-800" />
                )}
              </button>
            </div>
          </div>

          {/* Submit button */}
          <button
            type="submit"
            disabled={isLoading}
            className="w-full mt-6 py-3.5 bg-[#1e5144] hover:bg-[#163f35] text-white font-bold rounded-lg text-base shadow-xs transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {isLoading ? 'Ingresando...' : 'Ingresar'}
          </button>

          {/* Link to Signup */}
          {onNavigateToSignup && (
            <div className="text-center pt-2">
              <button
                type="button"
                onClick={onNavigateToSignup}
                className="text-xs sm:text-sm text-slate-700 hover:text-slate-950 font-medium cursor-pointer transition-colors"
              >
                ¿No tienes cuenta? <span className="text-[#1e5144] font-bold underline">Crea tu cuenta gratis</span>
              </button>
            </div>
          )}
        </form>
      </div>
    </main>
  );
};

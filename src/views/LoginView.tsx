import React, { useState } from 'react';
import { IoEyeOffOutline, IoEyeOutline, IoKeyOutline } from '../components/Icons';
import { supabase } from '../utils/supabase';
import {
  validateLoginCredentials,
  sendPasswordResetEmail,
  completePendingStoreRegistration
} from '../services/storeService';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { ADMIN_BASE, extractSafeAdminNext } from '../routing/dashboardRoutes';

interface LoginViewProps {
  onSuccess: (shopSlug: string, isAdmin?: boolean) => Promise<boolean> | boolean | void;
  onAdminSuccess?: () => void;
  onNavigateToSignup?: () => void;
  isPasswordRecoveryMode?: boolean;
  onPasswordRecoveryFinished?: () => void;
}

export const LoginView: React.FC<LoginViewProps> = ({
  onSuccess,
  onAdminSuccess,
  onNavigateToSignup,
  isPasswordRecoveryMode = false,
  onPasswordRecoveryFinished,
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
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  // Estados para modo "Nueva Contraseña" (PASSWORD_RECOVERY)
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [recoverySuccess, setRecoverySuccess] = useState(false);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);

  const goToAdmin = () => {
    if (onAdminSuccess) {
      onAdminSuccess();
    } else {
      window.history.pushState(null, '', '/admin');
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;
    setIsLoading(true);
    setErrorMessage(null);
    setInfoMessage(null);

    try {
      const result = await validateLoginCredentials(email, password);

      if (!result.success) {
        setErrorMessage(result.error || 'Correo o contraseña incorrectos.');
        return;
      }

      const safeAdminNext =
        typeof window !== 'undefined' ? extractSafeAdminNext(window.location.search) : null;
      const isNextAdmin =
        typeof window !== 'undefined' &&
        (window.location.pathname.toLowerCase() === ADMIN_BASE ||
          window.location.pathname.toLowerCase().startsWith(`${ADMIN_BASE}/`) ||
          Boolean(safeAdminNext));

      if (result.isAdmin && isNextAdmin) {
        goToAdmin();
        return;
      }

      if (result.slug) {
        const ok = await onSuccess(result.slug, Boolean(result.isAdmin));
        if (ok === false) {
          setErrorMessage('No se pudo cargar tu tienda. Inténtalo de nuevo en unos segundos.');
        }
        return;
      }

      if (result.isAdmin) {
        goToAdmin();
        return;
      }

      if (result.noStore) {
        // Intentar autocompletar alta pendiente si el usuario confirmó email
        const pending = await completePendingStoreRegistration();
        if (pending.success && pending.slug) {
          const ok = await onSuccess(pending.slug, false);
          if (ok === false) {
            setErrorMessage('No se pudo cargar tu tienda. Inténtalo de nuevo en unos segundos.');
          }
          return;
        }
        setInfoMessage('Tu cuenta no tiene una tienda asociada. Por favor completa el alta o contacta a soporte.');
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'No se pudo iniciar sesión. Inténtalo nuevamente.');
    } finally {
      // Siempre liberar el botón (antes quedaba en "Iniciando sesión..." si algo fallaba o tardaba)
      setIsLoading(false);
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecoveryError(null);

    if (newPassword.length < 8) {
      setRecoveryError('La contraseña debe tener al menos 8 caracteres.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setRecoveryError('Las contraseñas no coinciden. Por favor verifica.');
      return;
    }

    setIsUpdatingPassword(true);
    try {
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (error) {
        setRecoveryError(error.message || 'No se pudo actualizar la contraseña.');
      } else {
        setRecoverySuccess(true);
        setTimeout(() => {
          if (onPasswordRecoveryFinished) {
            onPasswordRecoveryFinished();
          } else {
            window.history.pushState(null, '', '/login');
            window.dispatchEvent(new PopStateEvent('popstate'));
          }
        }, 2000);
      }
    } catch (err: any) {
      setRecoveryError(err?.message || 'Error al actualizar la contraseña.');
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  const initialLetter = email ? email.charAt(0).toUpperCase() : 'L';

  // =========================================================================
  // VISTA: PANTALLA "NUEVA CONTRASEÑA" (PASSWORD_RECOVERY)
  // =========================================================================
  if (isPasswordRecoveryMode) {
    return (
      <main className="min-h-screen flex-1 bg-[#eff5f2] flex flex-col justify-center items-center px-4 py-16 sm:py-20 relative">
        <div className="w-full max-w-[390px] bg-white rounded-2xl shadow-[0_4px_25px_rgba(0,0,0,0.06)] p-7 pt-16 relative">
          <div className="w-24 h-24 rounded-full bg-[#1e5144] text-white flex items-center justify-center text-3xl font-light absolute -top-12 left-1/2 -translate-x-1/2 shadow-sm">
            <IoKeyOutline className="w-10 h-10" />
          </div>

          <div className="text-center mb-6">
            <h2 className="text-lg md:text-xl font-bold text-slate-900">Nueva contraseña</h2>
            <p className="text-sm text-slate-600 mt-1">
              Ingresa tu nueva clave de acceso de al menos 8 caracteres.
            </p>
          </div>

          {recoverySuccess ? (
            <div className="p-4 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-center text-sm font-semibold space-y-2">
              <p>✓ ¡Contraseña actualizada con éxito!</p>
              <p className="text-xs text-emerald-600">Entrando a tu panel...</p>
            </div>
          ) : (
            <form onSubmit={handleUpdatePassword} className="space-y-4">
              {recoveryError && (
                <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg font-medium text-center">
                  {recoveryError}
                </div>
              )}

              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1">
                  Nueva contraseña
                </label>
                <div className="relative flex items-center">
                  <input
                    type={showNewPassword ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full px-3.5 py-3 rounded-lg bg-[#edf2fa] border border-transparent focus:border-[#1e5144] focus:bg-white text-slate-900 outline-none pr-11 font-normal"
                    placeholder="Mínimo 8 caracteres"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword(!showNewPassword)}
                    className="absolute right-3 text-slate-500 hover:text-slate-800 p-1"
                  >
                    {showNewPassword ? <IoEyeOffOutline className="w-5 h-5" /> : <IoEyeOutline className="w-5 h-5" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1">
                  Confirmar contraseña
                </label>
                <input
                  type={showNewPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full px-3.5 py-3 rounded-lg bg-[#edf2fa] border border-transparent focus:border-[#1e5144] focus:bg-white text-slate-900 outline-none font-normal"
                  placeholder="Repite tu contraseña"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={isUpdatingPassword}
                className="w-full py-3.5 px-4 rounded-xl text-base font-bold text-white bg-[#1e5144] hover:bg-[#164034] transition-colors cursor-pointer shadow-sm disabled:opacity-75 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2"
              >
                {isUpdatingPassword ? (
                  <>
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>Guardando contraseña...</span>
                  </>
                ) : (
                  'Guardar nueva contraseña'
                )}
              </button>
            </form>
          )}
        </div>
      </main>
    );
  }

  // =========================================================================
  // VISTA: LOGIN REGULAR
  // =========================================================================
  return (
    <main className="min-h-screen flex-1 bg-[#eff5f2] flex flex-col justify-center items-center px-0 sm:px-4 py-16 sm:py-20 relative">
      {/* Forgot Password Modal */}
      {showForgotModal && (
        <div className="fixed inset-0 z-[130] bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-sm w-full max-h-[90dvh] overflow-y-auto p-6 text-slate-800 space-y-4 border border-slate-100">
            <h3 className="text-lg md:text-xl font-bold text-slate-900">
              Recuperar contraseña
            </h3>
            <p className="text-base text-slate-600 leading-relaxed">
              Ingresa el correo electrónico asociado a tu cuenta para enviarte un enlace de recuperación.
            </p>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-[#edf2fa] rounded-lg border border-slate-300 outline-none focus:border-[#1e5144]"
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
      <div className="w-full max-w-none sm:max-w-[390px] bg-[#eff5f2] sm:bg-white rounded-none sm:rounded-2xl shadow-none sm:shadow-[0_4px_25px_rgba(0,0,0,0.06)] px-6 py-7 pt-16 sm:p-7 sm:pt-16 relative">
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

          {infoMessage && (
            <div className="p-3 bg-amber-50 border border-amber-200 text-amber-800 text-sm rounded-lg font-medium text-center space-y-2">
              <p>{infoMessage}</p>
              {onNavigateToSignup && (
                <button
                  type="button"
                  onClick={onNavigateToSignup}
                  className="px-3 py-1 bg-[#1e5144] text-white text-xs font-bold rounded-md hover:bg-[#164034]"
                >
                  Crear mi tienda ahora
                </button>
              )}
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
                if (infoMessage) setInfoMessage(null);
              }}
              className="w-full px-3.5 py-3 rounded-lg bg-white sm:bg-[#edf2fa] border border-[#3b5998]/40 focus:border-[#1e5144] focus:bg-white text-slate-900 outline-none transition-all font-normal"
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
                  if (infoMessage) setInfoMessage(null);
                }}
                className="w-full px-3.5 py-3 rounded-lg bg-white sm:bg-[#edf2fa] border border-slate-200/80 sm:border-transparent focus:border-[#1e5144] focus:bg-white text-slate-900 outline-none transition-all pr-11 font-normal"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 text-slate-500 hover:text-slate-800 cursor-pointer p-1"
                aria-label={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
              >
                {showPassword ? (
                  <IoEyeOffOutline className="w-5 h-5" />
                ) : (
                  <IoEyeOutline className="w-5 h-5" />
                )}
              </button>
            </div>
          </div>

          {/* Submit button */}
          <button
            type="submit"
            disabled={isLoading}
            className="w-full py-3.5 px-4 rounded-xl text-base font-bold text-white bg-[#1e5144] hover:bg-[#163f35] transition-colors cursor-pointer shadow-sm disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {isLoading ? 'Iniciando sesión...' : 'Iniciar sesión'}
          </button>
        </form>

        {/* Bottom register link */}
        {onNavigateToSignup && (
          <div className="mt-7 text-center border-t border-slate-200/70 sm:border-slate-100 pt-5">
            <span className="text-slate-600 text-base">¿No tienes una cuenta? </span>
            <button
              type="button"
              onClick={onNavigateToSignup}
              className="text-[#1e5144] font-bold text-base hover:underline cursor-pointer"
            >
              Crea tu tienda gratis
            </button>
          </div>
        )}

        <div className="mt-4 empty:hidden">
          <PWAInstallButton variant="card" />
        </div>
      </div>
    </main>
  );
};

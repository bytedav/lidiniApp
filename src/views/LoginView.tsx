import React, { useEffect, useState } from 'react';
import { IoEyeOffOutline, IoEyeOutline, IoKeyOutline } from '../components/Icons';
import { supabase } from '../utils/supabase';
import {
  validateLoginCredentials,
  sendPasswordResetEmail,
  completePendingStoreRegistration,
  signInWithGoogleOAuth,
  type StoreInvitePreview,
} from '../services/storeService';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { ADMIN_BASE, extractSafeAdminNext } from '../routing/dashboardRoutes';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { AuthFramedStage, GoogleLogoIcon } from '../components/AuthFramedStage';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import { Field, FieldLabel } from '../components/ui/field';
import { Input } from '../components/ui/input';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '../components/ui/input-group';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Separator } from '../components/ui/separator';
import { Spinner } from '../components/ui/spinner';
import type { AccessibleBusinessSummary } from '../types';

interface LoginViewProps {
  onSuccess: (
    shopSlug: string,
    isAdmin?: boolean,
    stores?: AccessibleBusinessSummary[]
  ) => Promise<boolean> | boolean | void;
  onAdminSuccess?: () => void;
  onNavigateToSignup?: () => void;
  isPasswordRecoveryMode?: boolean;
  onPasswordRecoveryFinished?: () => void;
  initialEmail?: string;
  invitePreview?: StoreInvitePreview | null;
}

export const LoginView: React.FC<LoginViewProps> = ({
  onSuccess,
  onAdminSuccess,
  onNavigateToSignup,
  isPasswordRecoveryMode = false,
  onPasswordRecoveryFinished,
  initialEmail = '',
  invitePreview = null,
}) => {
  const [email, setEmail] = useState(initialEmail);
  useEffect(() => {
    if (initialEmail && !email) {
      setEmail(initialEmail);
    }
  }, [initialEmail]);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [forgotEmailSent, setForgotEmailSent] = useState(false);
  const [forgotEmailError, setForgotEmailError] = useState<string | null>(null);
  const [isSendingReset, setIsSendingReset] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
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
        const ok = await onSuccess(result.slug, Boolean(result.isAdmin), result.stores);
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
        await onSuccess('', false, result.stores || []);
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'No se pudo iniciar sesión. Inténtalo nuevamente.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    if (isLoading || isGoogleLoading) return;
    setIsGoogleLoading(true);
    setErrorMessage(null);
    setInfoMessage(null);
    try {
      const res = await signInWithGoogleOAuth();
      if (!res.success) {
        if (res.cancelled) {
          if (res.error) setInfoMessage(res.error);
        } else {
          setErrorMessage(res.error || 'No se pudo iniciar sesión con Google.');
        }
        setIsGoogleLoading(false);
        return;
      }

      if (res.verified) {
        const safeAdminNext =
          typeof window !== 'undefined' ? extractSafeAdminNext(window.location.search) : null;
        const isNextAdmin =
          typeof window !== 'undefined' &&
          (window.location.pathname.toLowerCase() === ADMIN_BASE ||
            window.location.pathname.toLowerCase().startsWith(`${ADMIN_BASE}/`) ||
            Boolean(safeAdminNext));

        if (res.isAdmin && isNextAdmin) {
          goToAdmin();
          setIsGoogleLoading(false);
          return;
        }

        const ok = await onSuccess(res.slug || '', Boolean(res.isAdmin), res.stores || []);
        if (ok === false) {
          setErrorMessage('No se pudo cargar tu tienda. Inténtalo de nuevo en unos segundos.');
        }
        setIsGoogleLoading(false);
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'No se pudo conectar con Google.');
      setIsGoogleLoading(false);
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

  // =========================================================================
  // VISTA: PANTALLA "NUEVA CONTRASEÑA" (PASSWORD_RECOVERY)
  // =========================================================================
  if (isPasswordRecoveryMode) {
    return (
      <AuthFramedStage>
        <Card className="w-full max-w-[25rem] bg-white rounded-2xl border-white/10 shadow-[0_24px_64px_rgba(0,0,0,0.45)] p-5 sm:p-6 gap-0">
          <div className="mb-4">
            <div className="w-10 h-10 md:w-9 md:h-9 rounded-xl bg-[#ecfdf5] text-[#164e43] flex items-center justify-center mb-2.5">
              <IoKeyOutline className="w-5 h-5 md:w-4.5 md:h-4.5" />
            </div>
            <h1 className="text-[1.375rem] sm:text-2xl font-bold tracking-tight text-slate-900">
              Nueva contraseña
            </h1>
            <p className="text-sm md:text-[0.8125rem] text-slate-500 mt-1">
              Ingresa tu nueva clave de acceso de al menos 8 caracteres.
            </p>
          </div>

          {recoverySuccess ? (
            <Alert className="p-3 bg-emerald-50 border-emerald-200 text-emerald-800 rounded-xl text-center">
              <AlertDescription className="col-span-full justify-items-center text-sm font-semibold text-emerald-800 space-y-1">
                <p>✓ ¡Contraseña actualizada con éxito!</p>
                <p className="text-xs text-emerald-600 font-normal">Entrando a tu panel...</p>
              </AlertDescription>
            </Alert>
          ) : (
            <form onSubmit={handleUpdatePassword} className="space-y-3">
              {recoveryError && (
                <Alert variant="destructive" className="p-3 bg-rose-50 border-rose-200 text-rose-700 rounded-xl">
                  <AlertDescription className="col-span-full text-sm md:text-[0.8125rem] font-medium text-rose-700">
                    {recoveryError}
                  </AlertDescription>
                </Alert>
              )}

              <Field className="gap-1.5">
                <FieldLabel className="text-sm md:text-[0.8125rem] font-semibold text-slate-800">
                  Nueva contraseña
                </FieldLabel>
                <InputGroup className="h-11 md:h-10 rounded-xl border-slate-200 bg-white has-[[data-slot=input-group-control]:focus-visible]:border-[#164e43] has-[[data-slot=input-group-control]:focus-visible]:ring-[#164e43]/15 shadow-none">
                  <InputGroupInput
                    type={showNewPassword ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="h-full px-3.5 text-base md:text-sm text-slate-900"
                    placeholder="Mínimo 8 caracteres"
                    required
                  />
                  <InputGroupAddon align="inline-end" className="pr-1.5">
                    <InputGroupButton
                      size="icon-xs"
                      onClick={() => setShowNewPassword(!showNewPassword)}
                      aria-label={showNewPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                      className="text-slate-400 hover:text-slate-700"
                    >
                      {showNewPassword ? (
                        <IoEyeOffOutline className="w-4 h-4" />
                      ) : (
                        <IoEyeOutline className="w-4 h-4" />
                      )}
                    </InputGroupButton>
                  </InputGroupAddon>
                </InputGroup>
              </Field>

              <Field className="gap-1.5">
                <FieldLabel className="text-sm md:text-[0.8125rem] font-semibold text-slate-800">
                  Confirmar contraseña
                </FieldLabel>
                <Input
                  type={showNewPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="h-11 md:h-10 px-3.5 rounded-xl border-slate-200 bg-white focus-visible:border-[#164e43] focus-visible:ring-[#164e43]/15 text-base md:text-sm text-slate-900 shadow-none"
                  placeholder="Repite tu contraseña"
                  required
                />
              </Field>

              <Button
                type="submit"
                disabled={isUpdatingPassword}
                className="w-full h-11 md:h-10 rounded-xl text-sm font-semibold text-white bg-[#164e43] hover:bg-[#123e35] shadow-none mt-1"
              >
                {isUpdatingPassword ? (
                  <>
                    <Spinner />
                    <span>Guardando contraseña...</span>
                  </>
                ) : (
                  'Guardar nueva contraseña'
                )}
              </Button>
            </form>
          )}
        </Card>
      </AuthFramedStage>
    );
  }

  // =========================================================================
  // VISTA: LOGIN REGULAR
  // =========================================================================
  const canSubmit = email.trim().length > 0 && password.length > 0;

  return (
    <AuthFramedStage>
      {/* Forgot Password Modal */}
      <Dialog
        open={showForgotModal}
        onOpenChange={(open) => {
          setShowForgotModal(open);
          if (!open) {
            setForgotEmailSent(false);
            setForgotEmailError(null);
          }
        }}
      >
        <DialogContent className="md:max-w-sm rounded-2xl p-4 sm:p-5 text-slate-800 space-y-3 border-slate-200/90">
          <DialogHeader className="text-left">
            <DialogTitle className="text-lg font-bold text-slate-900">
              Recuperar contraseña
            </DialogTitle>
            <DialogDescription className="text-sm md:text-[0.84375rem] text-slate-500 leading-relaxed">
              Ingresa el correo electrónico asociado a tu cuenta para enviarte un enlace de recuperación.
            </DialogDescription>
          </DialogHeader>
          <Input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="h-11 md:h-10 px-3.5 rounded-xl border-slate-200 bg-white focus-visible:border-[#164e43] focus-visible:ring-[#164e43]/15 text-base md:text-sm"
            placeholder="ejemplo@correo.com"
          />
          {forgotEmailSent && (
            <Alert className="bg-emerald-50 border-emerald-200 text-emerald-800 rounded-xl p-3">
              <AlertDescription className="col-span-full text-sm md:text-[0.8125rem] font-medium text-emerald-800">
                ✓ Se ha enviado el correo de recuperación. Revisa tu bandeja de entrada.
              </AlertDescription>
            </Alert>
          )}
          {forgotEmailError && (
            <Alert variant="destructive" className="bg-rose-50 border-rose-200 text-rose-700 rounded-xl p-3">
              <AlertDescription className="col-span-full text-sm md:text-[0.8125rem] font-medium text-rose-700">
                {forgotEmailError}
              </AlertDescription>
            </Alert>
          )}
          <DialogFooter className="gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setShowForgotModal(false);
                setForgotEmailSent(false);
                setForgotEmailError(null);
              }}
              className="rounded-xl text-sm md:text-[0.8125rem] font-semibold"
            >
              Cerrar
            </Button>
            <Button
              type="button"
              disabled={isSendingReset || !email.trim()}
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
              className="rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-sm md:text-[0.8125rem] font-semibold"
            >
              {isSendingReset ? 'Enviando...' : 'Enviar enlace'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Centered White Login Card */}
      <Card className="w-full max-w-[25rem] bg-white rounded-2xl border-white/10 shadow-[0_24px_64px_rgba(0,0,0,0.45)] p-5 sm:p-6 gap-0">
        {invitePreview && (
          <div className="mb-3 rounded-xl border border-emerald-200/80 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-950 leading-normal">
            Inicia sesión con <strong>{invitePreview.invitedEmail}</strong> para unirte a{' '}
            <strong>{invitePreview.storeName}</strong> ({invitePreview.role}).
          </div>
        )}
        <div className="mb-4">
          <h1 className="text-[1.375rem] sm:text-2xl font-bold tracking-tight text-slate-900">
            ¡Bienvenido de nuevo!
          </h1>
          <p className="text-sm md:text-[0.8125rem] text-slate-500 mt-1">
            Ingresa tus credenciales para acceder a tu tienda.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {errorMessage && (
            <Alert variant="destructive" className="p-3 bg-rose-50 border-rose-200 text-rose-700 rounded-xl">
              <AlertDescription className="col-span-full text-sm md:text-[0.8125rem] font-medium text-rose-700">
                {errorMessage}
              </AlertDescription>
            </Alert>
          )}

          {infoMessage && (
            <div className="p-3.5 bg-amber-50 border border-amber-200 text-amber-900 text-sm md:text-[0.8125rem] rounded-xl font-medium space-y-2.5">
              <p>{infoMessage}</p>
              {onNavigateToSignup && (
                <Button
                  type="button"
                  size="xs"
                  onClick={onNavigateToSignup}
                  className="bg-[#164e43] text-white font-semibold hover:bg-[#123e35]"
                >
                  Crear mi tienda ahora
                </Button>
              )}
            </div>
          )}

          {/* E-mail field */}
          <Field className="gap-1.5">
            <FieldLabel htmlFor="login-email" className="text-sm md:text-[0.8125rem] font-semibold text-slate-800">
              Email
            </FieldLabel>
            <Input
              id="login-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (errorMessage) setErrorMessage(null);
                if (infoMessage) setInfoMessage(null);
              }}
              className="h-11 md:h-10 px-3.5 rounded-xl border-slate-200 bg-white focus-visible:border-[#164e43] focus-visible:ring-[#164e43]/15 text-base md:text-sm text-slate-900 placeholder:text-slate-400 shadow-none"
              placeholder="ejemplo@correo.com"
              required
            />
          </Field>

          {/* Password field */}
          <Field className="gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <FieldLabel htmlFor="login-password" className="text-sm md:text-[0.8125rem] font-semibold text-slate-800">
                Contraseña
              </FieldLabel>
              <Button
                type="button"
                variant="link"
                onClick={() => setShowForgotModal(true)}
                className="h-auto p-0 py-1 md:py-0 text-[0.8125rem] md:text-[0.78125rem] text-[#164e43] hover:text-[#123e35] font-medium"
              >
                ¿Olvidaste tu contraseña?
              </Button>
            </div>
            <InputGroup className="h-11 md:h-10 rounded-xl border-slate-200 bg-white has-[[data-slot=input-group-control]:focus-visible]:border-[#164e43] has-[[data-slot=input-group-control]:focus-visible]:ring-[#164e43]/15 shadow-none">
              <InputGroupInput
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (errorMessage) setErrorMessage(null);
                  if (infoMessage) setInfoMessage(null);
                }}
                placeholder="Tu contraseña"
                className="h-full px-3.5 text-base md:text-sm text-slate-900 placeholder:text-slate-400"
                required
              />
              <InputGroupAddon align="inline-end" className="pr-1.5">
                <InputGroupButton
                  size="icon-xs"
                  onClick={() => setShowPassword(!showPassword)}
                  className="text-slate-400 hover:text-slate-700"
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                >
                  {showPassword ? (
                    <IoEyeOffOutline className="w-4 h-4" />
                  ) : (
                    <IoEyeOutline className="w-4 h-4" />
                  )}
                </InputGroupButton>
              </InputGroupAddon>
            </InputGroup>
          </Field>

          {/* Submit button */}
          <Button
            type="submit"
            disabled={isLoading || isGoogleLoading || !canSubmit}
            className="w-full h-11 md:h-10 rounded-xl text-sm font-semibold text-white bg-[#164e43] hover:bg-[#123e35] disabled:bg-slate-300 disabled:text-white disabled:opacity-100 shadow-none transition-colors mt-1"
          >
            {isLoading ? (
              <>
                <Spinner />
                <span>Iniciando sesión...</span>
              </>
            ) : (
              'Iniciar sesión'
            )}
          </Button>
        </form>

        <div className="my-3.5 flex items-center gap-3">
          <Separator className="flex-1" />
          <span className="text-xs font-medium text-slate-400">o</span>
          <Separator className="flex-1" />
        </div>

        <Button
          type="button"
          variant="outline"
          disabled={isLoading || isGoogleLoading}
          onClick={handleGoogleSignIn}
          className="w-full h-11 md:h-10 rounded-xl border-slate-200 bg-white hover:bg-slate-50 text-slate-800 font-semibold text-sm shadow-none gap-2.5"
        >
          {isGoogleLoading ? (
            <>
              <Spinner />
              <span>Conectando con Google...</span>
            </>
          ) : (
            <>
              <GoogleLogoIcon className="w-4 h-4 shrink-0" />
              <span>Continuar con Google</span>
            </>
          )}
        </Button>

        {onNavigateToSignup && (
          <p className="mt-4 text-center text-sm md:text-[0.8125rem] text-slate-500">
            ¿Aún no tienes una cuenta?{' '}
            <Button
              type="button"
              variant="link"
              onClick={onNavigateToSignup}
              className="h-auto p-0 py-1 md:py-0 text-[#164e43] hover:text-[#123e35] font-semibold text-sm md:text-[0.8125rem]"
            >
              Crear cuenta gratis
            </Button>
          </p>
        )}

        <div className="mt-3 empty:hidden">
          <PWAInstallButton variant="card" />
        </div>
      </Card>
    </AuthFramedStage>
  );
};


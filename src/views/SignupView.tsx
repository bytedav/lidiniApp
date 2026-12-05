import React, { useEffect, useRef, useState } from 'react';
import {
  IoCheckmarkCircle,
  IoEyeOffOutline,
  IoEyeOutline,
  IoInformationCircleOutline,
  IoMailOutline,
  IoSparklesOutline,
} from '../components/Icons';
import { AuthFramedStage, GoogleLogoIcon } from '../components/AuthFramedStage';
import {
  registerUserAccount,
  signInWithGoogleOAuth,
  markExplicitOnboardingIntent,
  clearExplicitOnboardingIntent,
  getPendingInviteToken,
  type StoreInvitePreview,
} from '../services/storeService';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select';
import { Separator } from '../components/ui/separator';
import { Spinner } from '../components/ui/spinner';
import type { AccessibleBusinessSummary } from '../types';

interface SignupViewProps {
  onSuccess: (account: { email: string; fullName: string; hasPhone?: boolean }) => void;
  onGoogleSuccess?: (
    shopSlug: string,
    isAdmin?: boolean,
    stores?: AccessibleBusinessSummary[]
  ) => Promise<boolean> | boolean | void;
  onNavigateToLogin: () => void | Promise<void>;
  initialEmail?: string;
  invitePreview?: StoreInvitePreview | null;
}

const COUNTRY_CODES = [
  { code: '+51', label: 'PE Perú', short: 'PE' },
  { code: '+52', label: 'MX México', short: 'MX' },
  { code: '+57', label: 'CO Colombia', short: 'CO' },
  { code: '+56', label: 'CL Chile', short: 'CL' },
  { code: '+54', label: 'AR Argentina', short: 'AR' },
];

export const SignupView: React.FC<SignupViewProps> = ({
  onSuccess,
  onGoogleSuccess,
  onNavigateToLogin,
  initialEmail = '',
  invitePreview = null,
}) => {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState(initialEmail);
  useEffect(() => {
    if (initialEmail && !email) {
      setEmail(initialEmail);
    }
  }, [initialEmail]);
  const [countryCode, setCountryCode] = useState('+51');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [isLoading, setIsLoading] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [emailConfirmationSent, setEmailConfirmationSent] = useState(false);
  const [legalDoc, setLegalDoc] = useState<'privacy' | 'terms' | null>(null);
  const submittingRef = useRef(false);

  const selectedCountry =
    COUNTRY_CODES.find((c) => c.code === countryCode) || COUNTRY_CODES[0];

  const handleGoogleSignup = async () => {
    if (isLoading || isGoogleLoading) return;
    const isInviteFlow = Boolean(invitePreview || getPendingInviteToken());
    if (isInviteFlow) {
      clearExplicitOnboardingIntent();
    } else {
      markExplicitOnboardingIntent();
    }
    setIsGoogleLoading(true);
    setErrorMessage(null);
    try {
      const res = await signInWithGoogleOAuth();
      if (!res.success) {
        if (!isInviteFlow) {
          clearExplicitOnboardingIntent();
        }
        if (!res.cancelled || res.error) {
          setErrorMessage(res.error || 'No se pudo continuar con Google.');
        }
        setIsGoogleLoading(false);
        return;
      }

      if (res.verified) {
        if (onGoogleSuccess) {
          await onGoogleSuccess(res.slug || '', Boolean(res.isAdmin), res.stores || []);
        }
        setIsGoogleLoading(false);
      }
    } catch (err: any) {
      if (!isInviteFlow) {
        clearExplicitOnboardingIntent();
      }
      setErrorMessage(err?.message || 'No se pudo conectar con Google.');
      setIsGoogleLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current || isLoading || isGoogleLoading) return;
    setErrorMessage(null);

    const cleanName = fullName.trim();
    const cleanEmail = email.trim().toLowerCase();

    if (cleanName.length < 2) {
      setErrorMessage('Por favor ingresa tu nombre completo.');
      return;
    }
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setErrorMessage('Por favor ingresa un correo electrónico válido.');
      return;
    }
    if (password.length < 8) {
      setErrorMessage('La contraseña debe tener al menos 8 caracteres.');
      return;
    }

    const isInviteFlow = Boolean(invitePreview || getPendingInviteToken());
    if (isInviteFlow) {
      clearExplicitOnboardingIntent();
    } else {
      markExplicitOnboardingIntent();
    }

    submittingRef.current = true;
    setIsLoading(true);
    let completed = false;

    try {
      const res = await registerUserAccount({
        fullName: cleanName,
        email: cleanEmail,
        phone: phone.trim() || undefined,
        countryCode,
        password: password.trim(),
      });

      if (res.success) {
        if (res.requiresEmailConfirmation) {
          setEmailConfirmationSent(true);
          return;
        }
        completed = true;
        onSuccess({
          email: res.email || cleanEmail,
          fullName: res.fullName || cleanName,
          hasPhone: Boolean(res.hasPhone),
        });
        return;
      }

      setErrorMessage(
        res.error || 'No se pudo crear tu cuenta. Por favor intenta de nuevo.'
      );
    } catch (err: any) {
      setErrorMessage(
        err?.message || 'Ocurrió un error al crear tu cuenta. Intenta nuevamente.'
      );
    } finally {
      if (!completed) {
        submittingRef.current = false;
        setIsLoading(false);
      }
    }
  };

  const localeIndicator = (
    <div
      aria-label="Idioma Español"
      className="inline-flex items-center gap-1.5 h-9 md:h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-700 font-medium select-none"
    >
      <span className="text-xs md:text-[0.6875rem] font-bold text-slate-500">ES</span>
      <span>Español</span>
    </div>
  );

  if (emailConfirmationSent) {
    return (
      <AuthFramedStage topRightAction={localeIndicator}>
        <Card className="w-full max-w-[25rem] bg-white rounded-2xl border-white/10 shadow-[0_24px_64px_rgba(0,0,0,0.45)] p-5 sm:p-6 text-center gap-0">
          <div className="w-11 h-11 rounded-2xl bg-[#ecfdf5] text-[#164e43] flex items-center justify-center mx-auto mb-3">
            <IoMailOutline className="w-5 h-5" />
          </div>
          <h1 className="text-[1.375rem] sm:text-2xl font-bold tracking-tight text-slate-900">
            Revisa tu correo
          </h1>
          <p className="text-sm md:text-[0.8125rem] text-slate-500 mt-1 leading-relaxed">
            Enviamos un enlace de confirmación a{' '}
            <strong className="font-semibold text-slate-800">{email}</strong>.
            Ábrelo para activar tu cuenta.
          </p>
          <Button
            type="button"
            onClick={onNavigateToLogin}
            className="w-full h-11 md:h-10 rounded-xl text-sm font-semibold text-white bg-[#164e43] hover:bg-[#123e35] shadow-none mt-4"
          >
            Ir a iniciar sesión
          </Button>
        </Card>
      </AuthFramedStage>
    );
  }

  return (
    <AuthFramedStage topRightAction={localeIndicator}>
      <Dialog
        open={legalDoc !== null}
        onOpenChange={(open) => {
          if (!open) setLegalDoc(null);
        }}
      >
        <DialogContent className="md:max-w-md rounded-2xl p-4 sm:p-5 text-slate-800 border-slate-200/90">
          <DialogHeader className="text-left">
            <DialogTitle className="text-lg font-bold text-slate-900">
              {legalDoc === 'privacy' ? 'Política de privacidad' : 'Términos de uso'}
            </DialogTitle>
            <DialogDescription className="text-sm md:text-[0.84375rem] text-slate-600 leading-relaxed pt-1">
              {legalDoc === 'privacy'
                ? 'Lidini protege tus datos personales y credenciales de acceso. Utilizamos tu nombre, correo y celular de contacto únicamente para gestionar tu cuenta y habilitar tus negocios en la plataforma.'
                : 'Al crear una cuenta en Lidini te comprometes a utilizar la plataforma conforme a la normativa vigente para gestionar tus canales de venta, catálogos y pedidos.'}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="pt-2">
            <Button
              type="button"
              onClick={() => setLegalDoc(null)}
              className="rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-sm md:text-[0.8125rem] font-semibold"
            >
              Entendido
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <div className="w-full max-w-[60rem] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-7 items-center py-1">
        {/* Left Column: Hero copy + compact live AI chat showcase + metrics */}
        <section className="hidden lg:flex lg:col-span-6 flex-col items-center text-center space-y-4">
          <div className="space-y-2.5 max-w-[27.5rem]">
            <h1 className="text-[2.25rem] xl:text-[2.625rem] font-extrabold text-white leading-[1.08] tracking-tight">
              ¡Vender en WhatsApp o Instagram nunca fue tan fácil!
            </h1>
            <p className="text-sm text-slate-300/85 leading-relaxed">
              Automatiza la atención, aumenta tu conversión y haz que tu marca despegue.
            </p>
          </div>

          {/* Compact AI Seller Showcase Card */}
          <div className="w-full max-w-[20.625rem] rounded-2xl border border-white/10 bg-white/[0.04] backdrop-blur-sm p-3.5 text-left space-y-2 shadow-[0_18px_40px_rgba(0,0,0,0.35)]">
            <div className="flex items-center gap-2.5 pb-2 border-b border-white/10">
              <div className="w-7 h-7 rounded-full bg-[#164e43] text-white text-[0.6875rem] font-bold flex items-center justify-center shrink-0">
                <IoSparklesOutline className="w-3.5 h-3.5" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white leading-tight">
                  Vendedor IA
                </div>
                <div className="flex items-center gap-1.5 text-[0.65625rem] text-emerald-400">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  <span>En línea</span>
                </div>
              </div>
            </div>

            <div className="flex justify-start">
              <div className="rounded-xl rounded-tl-xs bg-white/10 px-3 py-1.5 text-[0.71875rem] text-slate-100">
                Hola, ¿tienen el perfume Violeta?
              </div>
            </div>

            <div className="flex justify-end">
              <div className="rounded-xl rounded-tr-xs bg-[#164e43] px-3 py-1.5 text-[0.71875rem] text-white max-w-[85%]">
                ¡Sí! Nos queda en stock, te lo muestro:
              </div>
            </div>

            <div className="ml-auto w-[85%] rounded-xl border border-white/10 bg-white/[0.06] p-2.5 flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-emerald-400/35 to-[#164e43] border border-white/10 shrink-0" />
              <div className="min-w-0">
                <div className="text-[0.71875rem] font-semibold text-white truncate">
                  Perfume Violeta · 50 ml
                </div>
                <div className="text-[0.6875rem] font-bold text-emerald-300 tabular-nums">
                  S/ 89.00
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 flex items-center gap-2">
              <IoCheckmarkCircle className="w-4 h-4 text-emerald-400 shrink-0" />
              <div className="min-w-0">
                <div className="text-[0.6875rem] font-semibold text-white leading-tight">
                  Pago confirmado · S/ 89
                </div>
                <div className="text-[0.625rem] text-slate-300/80">
                  Pedido creado sin intervención humana
                </div>
              </div>
            </div>
          </div>

          {/* Social Proof Stats */}
          <div className="grid grid-cols-3 gap-4 pt-1 w-full max-w-[20.625rem]">
            <div>
              <div className="text-lg font-extrabold text-white tabular-nums">+900</div>
              <div className="text-[0.6875rem] text-slate-400 mt-0.5">marcas</div>
            </div>
            <div>
              <div className="text-lg font-extrabold text-white tabular-nums">S/ 50M+</div>
              <div className="text-[0.6875rem] text-slate-400 mt-0.5">en ventas</div>
            </div>
            <div>
              <div className="text-lg font-extrabold text-white tabular-nums">+3,2M</div>
              <div className="text-[0.6875rem] text-slate-400 mt-0.5">conversaciones</div>
            </div>
          </div>
        </section>

        {/* Right Column: User-only Registration Card */}
        <section className="lg:col-span-6 flex justify-center lg:justify-end">
          <Card className="w-full max-w-[25rem] bg-white rounded-2xl border-white/10 shadow-[0_24px_64px_rgba(0,0,0,0.45)] p-5 sm:p-6 gap-0">
            {invitePreview && (
              <div className="mb-3 rounded-xl border border-emerald-200/80 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-950 leading-normal">
                Crea tu cuenta con <strong>{invitePreview.invitedEmail}</strong> para unirte a{' '}
                <strong>{invitePreview.storeName}</strong> ({invitePreview.role}).
              </div>
            )}
            <h1 className="text-[1.375rem] sm:text-2xl font-bold tracking-tight text-slate-900">
              ¡Crea tu cuenta gratis!
            </h1>

            <div className="mt-3.5">
              <Button
                type="button"
                variant="outline"
                disabled={isLoading || isGoogleLoading}
                onClick={handleGoogleSignup}
                className="w-full h-11 md:h-10 rounded-xl border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-sm md:text-[0.84375rem] font-semibold shadow-none gap-2.5"
              >
                {isGoogleLoading ? (
                  <>
                    <Spinner className="w-4 h-4 text-slate-500" />
                    <span>Conectando con Google...</span>
                  </>
                ) : (
                  <>
                    <GoogleLogoIcon className="w-4 h-4 shrink-0" />
                    <span>Continuar con Google</span>
                  </>
                )}
              </Button>

              <p className="text-xs md:text-[0.6875rem] text-slate-500 text-center leading-relaxed mt-2">
                Al continuar con Google, estoy de acuerdo con la{' '}
                <button
                  type="button"
                  onClick={() => setLegalDoc('privacy')}
                  className="underline hover:text-slate-800 cursor-pointer"
                >
                  política de privacidad
                </button>{' '}
                y{' '}
                <button
                  type="button"
                  onClick={() => setLegalDoc('terms')}
                  className="underline hover:text-slate-800 cursor-pointer"
                >
                  términos de uso
                </button>
                .
              </p>
            </div>

            <div className="flex items-center gap-3 my-3">
              <Separator className="flex-1 bg-slate-200/80" />
              <span className="text-xs text-slate-400">o</span>
              <Separator className="flex-1 bg-slate-200/80" />
            </div>

            {errorMessage && (
              <Alert
                variant="destructive"
                className="mb-3 p-3 bg-rose-50 border-rose-200 text-rose-700 rounded-xl"
              >
                <AlertDescription className="col-span-full text-sm md:text-[0.8125rem] font-medium text-rose-700">
                  {errorMessage}
                </AlertDescription>
              </Alert>
            )}

            <form onSubmit={handleSubmit} className="space-y-3">
              <Field className="gap-1.5">
                <FieldLabel htmlFor="signup-name" className="text-sm md:text-[0.78125rem] font-semibold text-slate-800">
                  Nombre
                </FieldLabel>
                <Input
                  id="signup-name"
                  type="text"
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => {
                    setFullName(e.target.value);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  placeholder="Tu nombre"
                  className="h-11 md:h-10 px-3.5 rounded-xl border-slate-200 bg-white focus-visible:border-[#164e43] focus-visible:ring-[#164e43]/15 text-base md:text-sm text-slate-900 placeholder:text-slate-400 shadow-none"
                  required
                />
              </Field>

              <Field className="gap-1.5">
                <FieldLabel htmlFor="signup-email" className="text-sm md:text-[0.78125rem] font-semibold text-slate-800">
                  Email
                </FieldLabel>
                <Input
                  id="signup-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  placeholder="ejemplo@ejemplo.com"
                  className="h-11 md:h-10 px-3.5 rounded-xl border-slate-200 bg-white focus-visible:border-[#164e43] focus-visible:ring-[#164e43]/15 text-base md:text-sm text-slate-900 placeholder:text-slate-400 shadow-none"
                  required
                />
              </Field>

              <Field className="gap-1.5">
                <FieldLabel
                  htmlFor="signup-phone"
                  className="text-sm md:text-[0.78125rem] font-semibold text-slate-800 inline-flex items-center gap-1"
                >
                  <span>Celular de contacto</span>
                  <IoInformationCircleOutline
                    className="w-3.5 h-3.5 text-slate-400"
                    title="Opcional, para soporte y verificación de tu cuenta"
                  />
                </FieldLabel>
                <div className="flex items-center h-11 md:h-10 rounded-xl border border-slate-200 bg-white focus-within:border-[#164e43] focus-within:ring-2 focus-within:ring-[#164e43]/15 overflow-hidden">
                  <Select value={countryCode} onValueChange={setCountryCode}>
                    <SelectTrigger className="w-[6.625rem] h-full border-0 border-r border-slate-200 rounded-none bg-transparent px-2.5 text-sm md:text-[0.78125rem] font-medium text-slate-700 shadow-none focus-visible:ring-0 shrink-0">
                      <SelectValue>
                        <span className="font-semibold text-slate-500 mr-1">
                          {selectedCountry.short}
                        </span>
                        <span>{selectedCountry.code}</span>
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {COUNTRY_CODES.map((c) => (
                        <SelectItem key={c.code} value={c.code}>
                          {c.label} ({c.code})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input
                    id="signup-phone"
                    type="tel"
                    autoComplete="tel-national"
                    value={phone}
                    onChange={(e) => {
                      setPhone(e.target.value);
                      if (errorMessage) setErrorMessage(null);
                    }}
                    placeholder="999 999 999"
                    className="flex-1 h-full border-0 rounded-none bg-transparent px-3 text-base md:text-sm text-slate-900 placeholder:text-slate-400 shadow-none focus-visible:ring-0"
                  />
                </div>
              </Field>

              <Field className="gap-1.5">
                <FieldLabel htmlFor="signup-password" className="text-sm md:text-[0.78125rem] font-semibold text-slate-800">
                  Contraseña
                </FieldLabel>
                <InputGroup className="h-11 md:h-10 rounded-xl border-slate-200 bg-white has-[[data-slot=input-group-control]:focus-visible]:border-[#164e43] has-[[data-slot=input-group-control]:focus-visible]:ring-[#164e43]/15 shadow-none">
                  <InputGroupInput
                    id="signup-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (errorMessage) setErrorMessage(null);
                    }}
                    placeholder="Mínimo 8 caracteres"
                    className="h-full px-3.5 text-base md:text-sm text-slate-900 placeholder:text-slate-400"
                    required
                    minLength={8}
                  />
                  <InputGroupAddon align="inline-end" className="pr-1.5">
                    <InputGroupButton
                      size="icon-xs"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                      className="text-slate-400 hover:text-slate-700"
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

              <p className="text-xs md:text-[0.6875rem] text-slate-500 leading-relaxed pt-0.5">
                Al crear mi cuenta estoy de acuerdo con la{' '}
                <button
                  type="button"
                  onClick={() => setLegalDoc('privacy')}
                  className="underline hover:text-slate-800 cursor-pointer"
                >
                  política de privacidad
                </button>{' '}
                y{' '}
                <button
                  type="button"
                  onClick={() => setLegalDoc('terms')}
                  className="underline hover:text-slate-800 cursor-pointer"
                >
                  términos de uso
                </button>
                .
              </p>

              <Button
                type="submit"
                disabled={isLoading || isGoogleLoading}
                className="w-full h-11 md:h-10 rounded-xl text-sm font-semibold text-white bg-[#164e43] hover:bg-[#123e35] shadow-none"
              >
                {isLoading ? (
                  <>
                    <Spinner />
                    <span>Creando cuenta...</span>
                  </>
                ) : (
                  'Comenzar ahora'
                )}
              </Button>
            </form>

            <div className="mt-4 text-center text-sm md:text-[0.8125rem] text-slate-500">
              ¿Ya tienes una cuenta?{' '}
              <Button
                type="button"
                variant="link"
                onClick={onNavigateToLogin}
                className="h-auto p-0 py-1 md:py-0 text-sm md:text-[0.8125rem] font-semibold text-[#164e43] hover:text-[#123e35] no-underline hover:underline"
              >
                Accede a tu cuenta
              </Button>
            </div>
          </Card>
        </section>
      </div>
    </AuthFramedStage>
  );
};

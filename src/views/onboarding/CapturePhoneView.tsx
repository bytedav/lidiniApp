import React, { useRef, useState } from 'react';
import { saveCapturedPhone } from '../../services/storeService';
import { Alert, AlertDescription } from '../../components/ui/alert';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { Field, FieldLabel } from '../../components/ui/field';
import { Input } from '../../components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../components/ui/select';
import { Spinner } from '../../components/ui/spinner';
import { ONBOARDING_COUNTRY_CODES, OnboardingCleanStage } from './OnboardingCleanStage';

interface CapturePhoneViewProps {
  initialPhone?: string;
  initialCountryCode?: string;
  onSuccess: (result: { phone: string; countryCode: string }) => void;
  onLogout?: () => Promise<void> | void;
}

export const CapturePhoneView: React.FC<CapturePhoneViewProps> = ({
  initialPhone = '',
  initialCountryCode = '+51',
  onSuccess,
  onLogout,
}) => {
  const [countryCode, setCountryCode] = useState(initialCountryCode || '+51');
  const [phone, setPhone] = useState(() => {
    const clean = (initialPhone || '').trim();
    if (!clean) return '';
    return clean.startsWith('+') ? clean.replace(/^\+\d+\s*/, '') : clean;
  });
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const submittingRef = useRef(false);

  const selectedCountry =
    ONBOARDING_COUNTRY_CODES.find((c) => c.code === countryCode) || ONBOARDING_COUNTRY_CODES[0];
  const digits = phone.replace(/\D/g, '');
  const isValid = digits.length >= 6 && digits.length <= 15;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current || isSaving) return;

    if (!isValid) {
      setErrorMessage('Ingresa un número de teléfono válido (mínimo 6 dígitos).');
      return;
    }

    setErrorMessage(null);
    submittingRef.current = true;
    setIsSaving(true);
    let completed = false;

    try {
      const res = await saveCapturedPhone(phone.trim(), countryCode);
      if (res.success) {
        completed = true;
        onSuccess({
          phone: res.phone || `${countryCode} ${phone.trim()}`,
          countryCode: res.phoneCountryCode || countryCode,
        });
        return;
      }
      setErrorMessage(res.error || 'No se pudo guardar tu número de teléfono.');
    } catch (err: any) {
      setErrorMessage(err?.message || 'Ocurrió un error al guardar tu teléfono.');
    } finally {
      if (!completed) {
        submittingRef.current = false;
        setIsSaving(false);
      }
    }
  };

  return (
    <OnboardingCleanStage>
      <div className="w-full max-w-[24.5rem] mx-auto">
        <Card className="w-full bg-white rounded-2xl border border-slate-200/90 shadow-[0_8px_28px_rgba(15,23,42,0.05)] p-5 sm:p-6 gap-0">
          <h1 className="text-[1.375rem] sm:text-2xl font-bold tracking-tight text-slate-900 leading-[1.2] text-balance">
            Necesitamos tu número de teléfono
          </h1>
          <p className="text-sm md:text-[0.8125rem] text-slate-500 mt-1 leading-relaxed">
            Lo usaremos para contactarte sobre tu cuenta y dar soporte.
          </p>

          {errorMessage && (
            <Alert
              variant="destructive"
              className="mt-3 p-3 bg-rose-50 border-rose-200 text-rose-700 rounded-xl"
            >
              <AlertDescription className="col-span-full text-sm md:text-[0.8125rem] font-medium text-rose-700">
                {errorMessage}
              </AlertDescription>
            </Alert>
          )}

          <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
            <Field className="gap-1.5">
              <FieldLabel
                htmlFor="capture-phone-input"
                className="text-sm md:text-[0.78125rem] font-semibold text-slate-800"
              >
                Tu número
              </FieldLabel>
              <div className="flex items-center h-11 md:h-10 rounded-xl border border-slate-200 bg-white focus-within:border-[#164e43] focus-within:ring-2 focus-within:ring-[#164e43]/15 overflow-hidden">
                <Select value={countryCode} onValueChange={setCountryCode}>
                  <SelectTrigger className="w-auto min-w-[6.625rem] max-w-[9.5rem] h-full border-0 border-r border-slate-200 rounded-none bg-transparent px-2.5 text-sm md:text-[0.78125rem] font-medium text-slate-700 shadow-none focus-visible:ring-0 shrink-0">
                    <SelectValue>
                      <span className="font-semibold text-slate-500 mr-1">
                        {selectedCountry.short}
                      </span>
                      <span>{selectedCountry.country}</span>
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {ONBOARDING_COUNTRY_CODES.map((c) => (
                      <SelectItem key={c.code} value={c.code}>
                        {c.label} ({c.code})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Input
                  id="capture-phone-input"
                  type="tel"
                  autoComplete="tel-national"
                  autoFocus
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  placeholder="999 999 999"
                  className="flex-1 h-full border-0 rounded-none bg-transparent px-3 text-base md:text-sm text-slate-900 placeholder:text-slate-400 shadow-none focus-visible:ring-0 tabular-nums"
                  required
                />
              </div>
            </Field>

            <Button
              type="submit"
              disabled={!isValid || isSaving}
              className={`w-full h-11 md:h-10 rounded-xl text-sm font-semibold shadow-none transition-colors ${
                isValid
                  ? 'bg-[#164e43] hover:bg-[#123e35] text-white'
                  : 'bg-slate-200 text-slate-500 hover:bg-slate-200 cursor-not-allowed'
              }`}
            >
              {isSaving ? (
                <>
                  <Spinner className="w-4 h-4" />
                  <span>Guardando...</span>
                </>
              ) : (
                'Continuar'
              )}
            </Button>
          </form>
        </Card>

        {onLogout && (
          <div className="mt-3 text-center">
            <button
              type="button"
              onClick={() => void onLogout()}
              className="min-h-11 md:min-h-8 inline-flex items-center px-3 text-xs text-slate-500 hover:text-slate-800 underline-offset-4 hover:underline cursor-pointer select-none"
            >
              Cambiar de cuenta
            </button>
          </div>
        )}
      </div>
    </OnboardingCleanStage>
  );
};

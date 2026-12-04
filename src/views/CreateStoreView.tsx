import React, { useRef, useState } from 'react';
import {
  IoArrowBackOutline,
} from '../components/Icons';
import {
  completeOAuthStoreRegistration,
  loadBusinessCategories,
} from '../services/storeService';
import { DEFAULT_BUSINESS_CATEGORIES } from '../mockData';
import { StoreCreationQuota, StoreSettings } from '../types';
import { sanitizeSlugCandidate, validarNombre } from '@/lib/reserved';
import { useLiveSync } from '../hooks/useLiveSync';
import { AuthFramedStage } from '../components/AuthFramedStage';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Checkbox } from '../components/ui/checkbox';
import { Field, FieldDescription, FieldLabel } from '../components/ui/field';
import { Input } from '../components/ui/input';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from '../components/ui/input-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select';
import { Spinner } from '../components/ui/spinner';

interface CreateStoreViewProps {
  accountEmail: string;
  isCreatingAdditionalBusiness?: boolean;
  storeCreationQuota?: StoreCreationQuota | null;
  onSuccess: (newStore: StoreSettings) => void;
  onBackToBusinesses: () => void;
}

const COUNTRY_OPTIONS = [{ name: 'Perú', code: '+51', flag: '🇵🇪' }];

export const CreateStoreView: React.FC<CreateStoreViewProps> = ({
  accountEmail,
  isCreatingAdditionalBusiness = false,
  storeCreationQuota = null,
  onSuccess,
  onBackToBusinesses,
}) => {
  const [businessName, setBusinessName] = useState('');
  const [username, setUsername] = useState('');
  const [isUsernameCustomized, setIsUsernameCustomized] = useState(false);
  const [category, setCategory] = useState('');
  const [categoryOptions, setCategoryOptions] = useState<string[]>(DEFAULT_BUSINESS_CATEGORIES);

  const refreshCategories = async () => {
    const cats = await loadBusinessCategories();
    if (cats.length > 0) setCategoryOptions(cats);
  };

  React.useEffect(() => {
    void refreshCategories();
  }, []);

  useLiveSync({
    enabled: true,
    channelName: 'create-store-rubros-live',
    tables: [{ table: 'business_categories' }],
    onSync: refreshCategories,
    syncOnMount: false,
    pollMs: 20000,
    safetyPollMs: 60000,
  });

  const [selectedCountry, setSelectedCountry] = useState(COUNTRY_OPTIONS[0]);
  const [whatsappPhone, setWhatsappPhone] = useState('');
  const [selectedPersonalCountry, setSelectedPersonalCountry] = useState(COUNTRY_OPTIONS[0]);
  const [personalPhone, setPersonalPhone] = useState('');
  const [isSamePhone, setIsSamePhone] = useState(true);
  const [country, setCountry] = useState('Perú');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [limitReached, setLimitReached] = useState<boolean>(
    Boolean(storeCreationQuota && !storeCreationQuota.canCreateStore)
  );
  const submittingRef = useRef(false);

  const handleBusinessNameChange = (val: string) => {
    setBusinessName(val);
    if (!isUsernameCustomized) {
      setUsername(val.trim() ? sanitizeSlugCandidate(val) : '');
    }
  };

  const handleUsernameChange = (val: string) => {
    setIsUsernameCustomized(true);
    setUsername(val.toLowerCase().replace(/[^a-z0-9-]/g, ''));
  };

  const handleSamePhoneToggle = (checked: boolean) => {
    setIsSamePhone(checked);
    if (checked) {
      setSelectedPersonalCountry(selectedCountry);
      setPersonalPhone(whatsappPhone);
    }
  };

  const handleWhatsappChange = (val: string) => {
    setWhatsappPhone(val);
    if (isSamePhone) {
      setPersonalPhone(val);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current || isLoading) return;
    setErrorMessage(null);

    const fullWhatsapp = `${selectedCountry.code} ${whatsappPhone.trim()}`;
    const fullPersonal = isSamePhone
      ? fullWhatsapp
      : personalPhone.trim()
        ? `${selectedPersonalCountry.code} ${personalPhone.trim()}`
        : fullWhatsapp;

    if (!businessName.trim()) {
      setErrorMessage('Por favor ingresa el nombre de tu comercio.');
      return;
    }
    const slugValidation = validarNombre(username);
    if (!slugValidation.valid) {
      setErrorMessage(slugValidation.error || 'El enlace de tu tienda no es válido.');
      return;
    }
    if (!category) {
      setErrorMessage('Por favor selecciona un rubro para tu negocio.');
      return;
    }
    if (!whatsappPhone.trim()) {
      setErrorMessage('Por favor ingresa el número de WhatsApp del negocio.');
      return;
    }

    submittingRef.current = true;
    setIsLoading(true);

    let navigated = false;
    try {
      const res = await completeOAuthStoreRegistration({
        businessName: businessName.trim(),
        username: username.trim(),
        category: category.trim(),
        whatsappNumber: fullWhatsapp,
        personalPhone: fullPersonal,
        country: country.trim() || 'Perú',
        email: accountEmail.trim().toLowerCase(),
        ...(storeCreationQuota && storeCreationQuota.ownedStoreCount > 0 ? { createAdditional: true } : {}),
      });

      if (res.success && res.store) {
        navigated = true;
        onSuccess(res.store);
        return;
      }
      if (res.code === 'FREE_PLAN_STORE_LIMIT') {
        setLimitReached(true);
      }
      setErrorMessage(res.error || 'No se pudo crear tu tienda. Inténtalo nuevamente.');
    } catch (err: any) {
      setErrorMessage(err?.message || 'Error al crear la tienda.');
    } finally {
      if (!navigated) {
        submittingRef.current = false;
        setIsLoading(false);
      }
    }
  };

  const backButton = (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={isLoading}
      onClick={onBackToBusinesses}
      className="h-11 md:h-8 px-3.5 md:px-3 rounded-xl md:rounded-lg border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium shadow-none gap-1.5 select-none active:scale-[0.98]"
    >
      <IoArrowBackOutline className="w-4 h-4 md:w-3.5 md:h-3.5 text-slate-500" />
      <span>Volver</span>
    </Button>
  );

  if (limitReached) {
    const maxAllowed = storeCreationQuota?.maxStores ?? 1;
    return (
      <AuthFramedStage topRightAction={backButton}>
        <Card className="w-full max-w-[27.5rem] bg-white rounded-2xl border-white/10 shadow-[0_24px_64px_rgba(0,0,0,0.45)] p-5 gap-3">
          <div>
            <h1 className="text-[1.375rem] md:text-2xl font-bold tracking-tight text-slate-900 leading-[1.2]">
              Límite de negocios alcanzado
            </h1>
            <p className="text-sm md:text-[0.84375rem] text-slate-500 mt-1">
              {maxAllowed === 1
                ? 'Tu plan gratuito permite crear 1 negocio propio. Actualiza a un plan superior para crear más.'
                : `Has alcanzado el límite de ${maxAllowed} negocios de tu plan actual.`}
            </p>
          </div>
          <Alert className="p-3.5 bg-slate-50 border-slate-200 text-slate-700 rounded-xl">
            <AlertDescription className="col-span-full text-sm md:text-[0.8125rem] leading-relaxed text-slate-700">
              {errorMessage ||
                'Puedes acceder a tu negocio propio o a las tiendas donde fuiste invitado desde el selector de cuentas.'}
            </AlertDescription>
          </Alert>
          <Button
            type="button"
            onClick={onBackToBusinesses}
            className="w-full h-11 md:h-10 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-sm font-semibold shadow-none select-none active:scale-[0.98]"
          >
            Volver a mis negocios
          </Button>
        </Card>
      </AuthFramedStage>
    );
  }

  return (
    <AuthFramedStage topRightAction={backButton}>
      <Card className="w-full max-w-[28.75rem] bg-white rounded-2xl border-white/10 shadow-[0_24px_64px_rgba(0,0,0,0.45)] p-5 gap-0">
        <div className="mb-3.5">
          <h1 className="text-[1.375rem] md:text-2xl font-bold tracking-tight text-slate-900 leading-[1.2]">
            Crea tu tienda
          </h1>
          {accountEmail && (
            <p className="hidden md:block text-[0.8125rem] text-slate-500 mt-1">
              Cuenta: {accountEmail}
            </p>
          )}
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
            <FieldLabel className="text-sm md:text-[0.8125rem] font-semibold text-slate-800">
              Nombre del negocio
            </FieldLabel>
            <Input
              type="text"
              value={businessName}
              onChange={(e) => handleBusinessNameChange(e.target.value)}
              placeholder="Ej. Perfumería Violeta"
              className="h-11 md:h-10 px-3.5 rounded-xl border-slate-200 bg-white focus-visible:border-[#164e43] focus-visible:ring-[#164e43]/15 text-base md:text-sm text-slate-900 placeholder:text-slate-400 shadow-none"
              required
            />
          </Field>

          <Field className="gap-1.5">
            <FieldLabel className="text-sm md:text-[0.8125rem] font-semibold text-slate-800">
              Enlace de tu tienda
            </FieldLabel>
            <InputGroup className="h-11 md:h-10 rounded-xl overflow-hidden border-slate-200 bg-white has-[[data-slot=input-group-control]:focus-visible]:border-[#164e43] has-[[data-slot=input-group-control]:focus-visible]:ring-[#164e43]/15 shadow-none">
              <InputGroupAddon align="inline-start" className="self-stretch bg-slate-50 px-3 border-r border-slate-200">
                <InputGroupText className="text-slate-500 font-medium text-xs select-none">
                  lidini.com/
                </InputGroupText>
              </InputGroupAddon>
              <InputGroupInput
                type="text"
                value={username}
                onChange={(e) => handleUsernameChange(e.target.value)}
                placeholder="mi-tienda"
                className="h-full px-3 text-base md:text-sm text-slate-900 placeholder:text-slate-400"
                required
              />
            </InputGroup>
            <FieldDescription className="text-xs text-slate-500">
              Tu tienda abrirá en{' '}
              <span className="font-mono text-slate-700">
                {(username.trim().toLowerCase() || 'mi-tienda')}.lidini.com
              </span>{' '}
              y{' '}
              <span className="font-mono text-slate-700">
                lidini.com/{username.trim().toLowerCase() || 'mi-tienda'}
              </span>
              .
            </FieldDescription>
          </Field>

          <Field className="gap-1.5">
            <FieldLabel className="text-sm md:text-[0.8125rem] font-semibold text-slate-800">Rubro</FieldLabel>
            <Select value={category} onValueChange={setCategory} required>
              <SelectTrigger className="w-full h-11 md:h-10 px-3.5 rounded-xl border-slate-200 bg-white text-base md:text-sm text-slate-900 shadow-none focus-visible:border-[#164e43] focus-visible:ring-[#164e43]/15">
                <SelectValue placeholder="Selecciona un rubro" />
              </SelectTrigger>
              <SelectContent>
                {categoryOptions.map((cat) => (
                  <SelectItem key={cat} value={cat}>
                    {cat}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>

          <Field className="gap-1.5">
            <FieldLabel className="text-sm md:text-[0.8125rem] font-semibold text-slate-800">
              WhatsApp del negocio
            </FieldLabel>
            <div className="flex gap-2">
              <Select
                value={selectedCountry.name}
                onValueChange={(val) => {
                  const found = COUNTRY_OPTIONS.find((c) => c.name === val);
                  if (found) {
                    setSelectedCountry(found);
                    setCountry(found.name);
                  }
                }}
              >
                <SelectTrigger className="w-[6.5rem] h-11 md:h-10 px-3 rounded-xl border-slate-200 bg-white text-base md:text-sm font-medium text-slate-800 shadow-none shrink-0">
                  <SelectValue>
                    {selectedCountry.flag} {selectedCountry.code}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {COUNTRY_OPTIONS.map((c) => (
                    <SelectItem key={c.name} value={c.name}>
                      {c.flag} {c.code}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                type="tel"
                value={whatsappPhone}
                onChange={(e) => handleWhatsappChange(e.target.value)}
                placeholder="999 999 999"
                className="flex-1 h-11 md:h-10 px-3.5 rounded-xl border-slate-200 bg-white focus-visible:border-[#164e43] focus-visible:ring-[#164e43]/15 text-base md:text-sm text-slate-900 placeholder:text-slate-400 shadow-none"
                required
              />
            </div>
          </Field>

          <label className="flex items-center gap-2.5 min-h-11 md:min-h-0 text-sm md:text-xs text-slate-600 cursor-pointer select-none">
            <Checkbox
              checked={isSamePhone}
              onCheckedChange={(v) => handleSamePhoneToggle(Boolean(v))}
              className="data-[state=checked]:bg-[#164e43] data-[state=checked]:border-[#164e43]"
            />
            <span>Usar el mismo número como teléfono personal</span>
          </label>

          {!isSamePhone && (
            <Field className="gap-1.5">
              <FieldLabel className="text-sm md:text-[0.8125rem] font-semibold text-slate-800">
                Teléfono personal
              </FieldLabel>
              <div className="flex gap-2">
                <Select
                  value={selectedPersonalCountry.name}
                  onValueChange={(val) => {
                    const found = COUNTRY_OPTIONS.find((c) => c.name === val);
                    if (found) setSelectedPersonalCountry(found);
                  }}
                >
                  <SelectTrigger className="w-[6.5rem] h-11 md:h-10 px-3 rounded-xl border-slate-200 bg-white text-base md:text-sm font-medium text-slate-800 shadow-none shrink-0">
                    <SelectValue>
                      {selectedPersonalCountry.flag} {selectedPersonalCountry.code}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {COUNTRY_OPTIONS.map((c) => (
                      <SelectItem key={c.name} value={c.name}>
                        {c.flag} {c.code}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Input
                  type="tel"
                  value={personalPhone}
                  onChange={(e) => setPersonalPhone(e.target.value)}
                  placeholder="999 999 999"
                  className="flex-1 h-11 md:h-10 px-3.5 rounded-xl border-slate-200 bg-white focus-visible:border-[#164e43] focus-visible:ring-[#164e43]/15 text-base md:text-sm text-slate-900 placeholder:text-slate-400 shadow-none"
                />
              </div>
            </Field>
          )}

          <Button
            type="submit"
            disabled={isLoading}
            className="w-full h-11 md:h-10 rounded-xl text-sm font-semibold text-white bg-[#164e43] hover:bg-[#123e35] shadow-none mt-1 select-none active:scale-[0.98]"
          >
            {isLoading ? (
              <>
                <Spinner />
                <span>Creando tienda...</span>
              </>
            ) : (
              'Abrir mi tienda'
            )}
          </Button>
        </form>
      </Card>
    </AuthFramedStage>
  );
};

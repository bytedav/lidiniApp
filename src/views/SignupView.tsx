import React, { useState, useRef } from 'react';
import {
  IoEyeOffOutline,
  IoEyeOutline,
  IoChevronDownOutline,
  IoCheckmarkCircleOutline,
  IoMailOutline,
} from 'react-icons/io5';
import { loadBusinessCategories, registerUserAndStore, RegisterData } from '../services/storeService';
import { DEFAULT_BUSINESS_CATEGORIES } from '../mockData';
import { StoreSettings } from '../types';
import { useLiveSync } from '../hooks/useLiveSync';

interface SignupViewProps {
  onSuccess: (newStore: StoreSettings) => void;
  onNavigateToLogin: () => void;
}

const COUNTRY_OPTIONS = [
  { name: 'Perú', code: '+51', flag: '🇵🇪' },
];

export const SignupView: React.FC<SignupViewProps> = ({
  onSuccess,
  onNavigateToLogin,
}) => {
  const [businessName, setBusinessName] = useState('');
  const [username, setUsername] = useState('');
  const [isUsernameCustomized, setIsUsernameCustomized] = useState(false);
  const [category, setCategory] = useState('');
  const [categoryOptions, setCategoryOptions] = useState<string[]>(DEFAULT_BUSINESS_CATEGORIES);

  const refreshSignupCategories = async () => {
    const cats = await loadBusinessCategories();
    if (cats.length > 0) setCategoryOptions(cats);
  };

  React.useEffect(() => {
    void refreshSignupCategories();
  }, []);

  useLiveSync({
    enabled: true,
    channelName: 'signup-rubros-live',
    tables: [{ table: 'business_categories' }],
    onSync: refreshSignupCategories,
    syncOnMount: false,
    pollMs: 20000,
    safetyPollMs: 60000,
  });
  const [selectedCountry, setSelectedCountry] = useState(COUNTRY_OPTIONS[0]);
  const [whatsappPhone, setWhatsappPhone] = useState('');
  const [selectedPersonalCountry, setSelectedPersonalCountry] = useState(COUNTRY_OPTIONS[0]);
  const [personalPhone, setPersonalPhone] = useState('');
  const [isSamePhone, setIsSamePhone] = useState(false);
  const [country, setCountry] = useState('Perú');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [emailConfirmationSent, setEmailConfirmationSent] = useState(false);
  const submittingRef = useRef(false);

  // Auto-generate username slug from business name if user hasn't explicitly edited username
  const handleBusinessNameChange = (val: string) => {
    setBusinessName(val);
    if (!isUsernameCustomized) {
      const generatedSlug = val
        .toLowerCase()
        .trim()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '');
      setUsername(generatedSlug);
    }
  };

  const handleUsernameChange = (val: string) => {
    setIsUsernameCustomized(true);
    const clean = val.toLowerCase().replace(/[^a-z0-9_-]/g, '');
    setUsername(clean);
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
    if (!username.trim() || username.trim().length < 3) {
      setErrorMessage('El nombre de usuario debe contener al menos 3 caracteres.');
      return;
    }
    if (!category) {
      setErrorMessage('Por favor selecciona una categoría para tu comercio.');
      return;
    }
    if (!whatsappPhone.trim()) {
      setErrorMessage('Por favor ingresa tu número de WhatsApp donde recibirás los pedidos.');
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      setErrorMessage('Por favor ingresa un correo electrónico válido.');
      return;
    }
    if (password.length < 8) {
      setErrorMessage('La contraseña debe tener al menos 8 caracteres.');
      return;
    }

    submittingRef.current = true;
    setIsLoading(true);

    let navigatedToWelcome = false;
    try {
      const payload: RegisterData = {
        businessName: businessName.trim(),
        username: username.trim(),
        category: category.trim(),
        whatsappNumber: fullWhatsapp,
        personalPhone: fullPersonal,
        country: country.trim() || 'Perú',
        email: email.trim().toLowerCase(),
        password: password.trim(),
      };

      const res = await registerUserAndStore(payload);

      if (res.success) {
        if (res.store) {
          navigatedToWelcome = true;
          onSuccess(res.store);
          return;
        } else if (res.requiresEmailConfirmation) {
          setEmailConfirmationSent(true);
          return;
        }
      }
      setErrorMessage(res.error || 'Ocurrió un error al crear la cuenta. Por favor intenta de nuevo.');
    } catch (err: any) {
      console.error('Error inesperado en registro:', err);
      setErrorMessage(err?.message || 'Ocurrió un error al crear la cuenta. Por favor intenta de nuevo.');
    } finally {
      if (!navigatedToWelcome) {
        submittingRef.current = false;
        setIsLoading(false);
      }
    }
  };

  if (emailConfirmationSent) {
    // Mismo estilo que la pantalla "Nueva contraseña"
    return (
      <main className="min-h-screen flex-1 bg-[#eff5f2] flex flex-col justify-center items-center px-4 py-16 sm:py-20 relative">
        <div className="w-full max-w-[390px] bg-white rounded-2xl border border-emerald-900/10 shadow-[0_10px_30px_rgba(15,23,42,0.08)] p-7 pt-16 relative">
          <div className="w-24 h-24 rounded-full bg-[#1e5144] text-white flex items-center justify-center absolute -top-12 left-1/2 -translate-x-1/2 shadow-sm">
            <IoMailOutline className="w-10 h-10" />
          </div>

          <div className="text-center mb-6">
            <h2 className="text-xl font-bold text-slate-900">Revisa tu correo electrónico</h2>
            <p className="text-sm text-slate-600 mt-1">
              Hemos enviado un enlace de confirmación a <strong className="text-slate-800">{email}</strong>.
              Por favor haz clic en el enlace para verificar tu cuenta.
            </p>
          </div>

          <div className="p-3 mb-5 rounded-xl border bg-emerald-50 border-emerald-200 text-emerald-800 text-center text-sm font-semibold">
            Una vez confirmado tu correo, tu tienda quedará lista y podrás iniciar sesión directamente.
          </div>

          <button
            type="button"
            onClick={onNavigateToLogin}
            className="w-full py-3.5 px-4 rounded-xl text-base font-bold text-white bg-[#1e5144] hover:bg-[#164034] transition-colors cursor-pointer shadow-sm"
          >
            Ir a Iniciar Sesión
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen flex-1 bg-[#48bb78] px-0 pt-6 pb-8 sm:px-8 lg:px-12 lg:pt-10 lg:pb-12 flex">
      <div className="w-full max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-12 items-start">
        {/* Columna izquierda / Encabezado móvil */}
        <section className="px-5 sm:px-1 lg:p-0 lg:col-span-6 flex flex-col justify-start lg:pt-4 text-left">
          <div>
            <div className="inline-flex items-center gap-2.5 lg:gap-3">
              <svg
                width={36}
                height={36}
                viewBox="0 0 32 32"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                aria-hidden="true"
                className="w-7 h-7 sm:w-8 sm:h-8 lg:w-9 lg:h-9"
              >
                <path
                  d="M5 14V11C5 9.89543 5.89543 9 7 9H25C26.1046 9 27 9.89543 27 11V14C27 15.6569 25.6569 17 24 17C22.3431 17 21 15.6569 21 14C21 15.6569 19.6569 17 18 17C16.3431 17 15 15.6569 15 14C15 15.6569 13.6569 17 12 17C10.3431 17 9 15.6569 9 14C9 15.6569 7.65685 17 6 17C4.34315 17 5 15.6569 5 14Z"
                  fill="#FFFFFF"
                />
                <path
                  d="M7 17V24C7 25.1046 7.89543 26 9 26H23C24.1046 26 25 25.1046 25 24V17"
                  stroke="#FFFFFF"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
                <path d="M13 26V20H19V26" fill="#FFFFFF" />
              </svg>
              <span className="!text-[22px] sm:!text-[26px] lg:!text-[30px] font-black tracking-wide text-white">LIDINI</span>
            </div>

            <h1 className="mt-4 lg:mt-8 !text-[25px] sm:!text-[34px] lg:!text-[62px] xl:!text-[68px] font-extrabold text-white !leading-[1.12] lg:!leading-[1.08] tracking-tight">
              Abre hoy tu{' '}
              <br className="hidden lg:inline" />
              tienda online
            </h1>

            <p className="mt-2.5 lg:mt-5 !text-[15.5px] sm:!text-[17px] lg:!text-[23px] text-[#0f2e1d] !leading-snug lg:!leading-relaxed max-w-xl">
              Publica tus productos y{' '}
              <strong className="font-bold text-[#0a2315]">potencia tus ventas</strong> recibiendo
              pedidos ilimitados por WhatsApp.
            </p>

            <ul className="hidden lg:block mt-7 space-y-3.5 !text-[19px] text-white">
              <li className="flex items-center gap-3.5">
                <IoCheckmarkCircleOutline className="w-6 h-6 text-[#114228] shrink-0" />
                <span className="text-white">
                  <strong className="font-bold text-white">Ahorra tiempo</strong> en la gestión de
                  tu negocio
                </span>
              </li>
              <li className="flex items-center gap-3.5">
                <IoCheckmarkCircleOutline className="w-6 h-6 text-[#114228] shrink-0" />
                <span className="text-white">
                  Administra tu tienda{' '}
                  <strong className="font-bold text-white">desde cualquier dispositivo</strong>
                </span>
              </li>
              <li className="flex items-center gap-3.5">
                <IoCheckmarkCircleOutline className="w-6 h-6 text-[#114228] shrink-0" />
                <span className="text-white">
                  <strong className="font-bold text-white">Alcanza más clientes</strong>{' '}
                  vendiendo por internet
                </span>
              </li>
            </ul>
          </div>

          <div className="hidden lg:block relative mt-5 w-full max-w-[540px]">
            <img
              src="/assets/aistudio/image_febd175a.png"
              alt="Vista previa de tu tienda online y pedidos por WhatsApp"
              className="w-full h-auto block select-none"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-[#48bb78] to-transparent"
            />
          </div>
        </section>

        {/* Columna derecha / Tarjeta del formulario */}
        <section className="lg:col-span-6 flex justify-center lg:justify-end items-start lg:pb-0">
          <div className="w-full lg:max-w-[540px] bg-white rounded-2xl border-y sm:border border-emerald-950/10 shadow-[0_14px_40px_rgba(0,0,0,0.14)] px-5 py-6 sm:px-8 sm:py-8 lg:p-9 relative">
            <div className="mb-6">
              <h2 className="!text-[25px] sm:!text-[28px] font-bold text-slate-900 tracking-tight">
                Crea tu cuenta gratis
              </h2>
            </div>

        {errorMessage && (
          <div className="mb-5 p-3.5 bg-rose-50 border border-rose-200 text-rose-700 text-xs sm:text-sm rounded-xl font-medium">
            {errorMessage}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 text-xs sm:text-sm">
          {/* Nombre del comercio */}
          <div>
            <label className="block font-semibold text-slate-800 mb-1.5">
              Nombre del comercio <span className="text-emerald-600 font-bold">*</span>
            </label>
            <input
              type="text"
              value={businessName}
              onChange={(e) => handleBusinessNameChange(e.target.value)}
              placeholder="Nombre de mi comercio"
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#edf2fa] border border-transparent focus:border-[#1e5144] focus:bg-white text-slate-900 outline-none transition-all placeholder:text-slate-400"
              required
            />
          </div>

          {/* Nombre de usuario (replaces pency.app with lidini.com) */}
          <div>
            <label className="block font-semibold text-slate-800 mb-1.5">
              Nombre de usuario <span className="text-emerald-600 font-bold">*</span>
            </label>
            <div className="flex rounded-lg overflow-hidden border border-slate-300 focus-within:border-[#1e5144] focus-within:ring-1 focus-within:ring-[#1e5144]">
              <span className="inline-flex items-center px-3.5 bg-[#edf2fa] text-slate-600 font-medium text-xs sm:text-sm select-none border-r border-slate-200">
                https://lidini.com/
              </span>
              <input
                type="text"
                value={username}
                onChange={(e) => handleUsernameChange(e.target.value)}
                placeholder="mi-tienda"
                className="w-full px-3.5 py-2.5 bg-white text-slate-900 outline-none transition-all placeholder:text-slate-400 text-xs sm:text-sm"
                required
              />
            </div>
            <p className="text-[11px] text-slate-500 mt-1">
              Este será el enlace público donde tus clientes verán tu catálogo.
            </p>
          </div>

          {/* Rubro del comercio */}
          <div>
            <label className="block font-semibold text-slate-800 mb-1.5">
              Rubro del comercio <span className="text-emerald-600 font-bold">*</span>
            </label>
            <div className="relative">
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full appearance-none px-3.5 py-2.5 rounded-lg bg-[#edf2fa] border border-transparent focus:border-[#1e5144] focus:bg-white text-slate-900 outline-none transition-all cursor-pointer pr-10"
                required
              >
                <option value="" disabled>Seleccione una categoria</option>
                {categoryOptions.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              <IoChevronDownOutline className="w-4 h-4 text-slate-500 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>

          {/* WhatsApp donde recibirás los pedidos */}
          <div>
            <label className="block font-semibold text-slate-800 mb-1.5">
              WhatsApp donde recibirás los pedidos <span className="text-emerald-600 font-bold">*</span>
            </label>
            <div className="flex rounded-lg overflow-hidden bg-[#edf2fa] focus-within:bg-white focus-within:ring-1 focus-within:ring-[#1e5144] border border-transparent focus-within:border-[#1e5144]">
              {/* Country dropdown */}
              <div className="relative flex items-center px-2.5 border-r border-slate-200/80 bg-slate-100/60 cursor-pointer">
                <span className="text-base mr-1.5">{selectedCountry.flag}</span>
                <span className="text-xs font-semibold text-slate-700 mr-1">{selectedCountry.code}</span>
                <select
                  value={selectedCountry.code}
                  onChange={(e) => {
                    const found = COUNTRY_OPTIONS.find((c) => c.code === e.target.value);
                    if (found) setSelectedCountry(found);
                  }}
                  className="absolute inset-0 opacity-0 cursor-pointer w-full"
                >
                  {COUNTRY_OPTIONS.map((c) => (
                    <option key={c.name} value={c.code}>
                      {c.flag} {c.name} ({c.code})
                    </option>
                  ))}
                </select>
                <IoChevronDownOutline className="w-3 h-3 text-slate-500" />
              </div>
              <input
                type="tel"
                value={whatsappPhone}
                onChange={(e) => handleWhatsappChange(e.target.value)}
                placeholder="1144440000"
                className="w-full px-3.5 py-2.5 bg-transparent text-slate-900 outline-none placeholder:text-slate-400"
                required
              />
            </div>
          </div>

          {/* Teléfono personal */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block font-semibold text-slate-800">
                Telefono personal <span className="text-emerald-600 font-bold">*</span>
              </label>
              <label className="flex items-center gap-1.5 text-[11px] text-[#1e5144] font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={isSamePhone}
                  onChange={(e) => handleSamePhoneToggle(e.target.checked)}
                  className="w-3.5 h-3.5 accent-[#1e5144] rounded"
                />
                Igual que WhatsApp
              </label>
            </div>
            <div className={`flex rounded-lg overflow-hidden border border-transparent transition-all ${
              isSamePhone ? 'bg-slate-100 opacity-70' : 'bg-[#edf2fa] focus-within:bg-white focus-within:border-[#1e5144]'
            }`}>
              <div className="relative flex items-center px-2.5 border-r border-slate-200/80 bg-slate-100/60 cursor-pointer">
                <span className="text-base mr-1.5">{selectedPersonalCountry.flag}</span>
                <span className="text-xs font-semibold text-slate-700 mr-1">{selectedPersonalCountry.code}</span>
                <select
                  disabled={isSamePhone}
                  value={selectedPersonalCountry.code}
                  onChange={(e) => {
                    const found = COUNTRY_OPTIONS.find((c) => c.code === e.target.value);
                    if (found) setSelectedPersonalCountry(found);
                  }}
                  className="absolute inset-0 opacity-0 cursor-pointer w-full disabled:cursor-not-allowed"
                >
                  {COUNTRY_OPTIONS.map((c) => (
                    <option key={c.name} value={c.code}>
                      {c.flag} {c.name} ({c.code})
                    </option>
                  ))}
                </select>
                <IoChevronDownOutline className="w-3 h-3 text-slate-500" />
              </div>
              <input
                type="tel"
                disabled={isSamePhone}
                value={personalPhone}
                onChange={(e) => setPersonalPhone(e.target.value)}
                placeholder="1144440000"
                className="w-full px-3.5 py-2.5 bg-transparent text-slate-900 outline-none placeholder:text-slate-400 disabled:cursor-not-allowed"
                required={!isSamePhone}
              />
            </div>
            <p className="text-[11px] text-slate-500 mt-1">
              Este telefono puede ser igual que el del comercio
            </p>
          </div>

          {/* País */}
          <div>
            <label className="block font-semibold text-slate-800 mb-1.5">
              País <span className="text-emerald-600 font-bold">*</span>
            </label>
            <div className="relative">
              <select
                value={country}
                onChange={(e) => {
                  setCountry(e.target.value);
                  const matched = COUNTRY_OPTIONS.find((c) => c.name === e.target.value);
                  if (matched) {
                    setSelectedCountry(matched);
                    if (isSamePhone) setSelectedPersonalCountry(matched);
                  }
                }}
                className="w-full appearance-none px-3.5 py-2.5 rounded-lg bg-[#edf2fa] border border-transparent focus:border-[#1e5144] focus:bg-white text-slate-900 outline-none transition-all cursor-pointer pr-10"
                required
              >
                <option value="" disabled>Selecciona un país</option>
                {COUNTRY_OPTIONS.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.flag} {c.name}
                  </option>
                ))}
              </select>
              <IoChevronDownOutline className="w-4 h-4 text-slate-500 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>

          {/* E-mail */}
          <div>
            <label className="block font-semibold text-slate-800 mb-1.5">
              E-mail <span className="text-emerald-600 font-bold">*</span>
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="tucomercio@gmail.com"
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#edf2fa] border border-transparent focus:border-[#1e5144] focus:bg-white text-slate-900 outline-none transition-all placeholder:text-slate-400"
              required
            />
          </div>

          {/* Contraseña */}
          <div>
            <label className="block font-semibold text-slate-800 mb-1.5">
              Contraseña <span className="text-emerald-600 font-bold">*</span>
            </label>
            <div className="relative flex items-center">
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#edf2fa] border border-transparent focus:border-[#1e5144] focus:bg-white text-slate-900 outline-none transition-all pr-10 font-mono tracking-wider"
                required
                minLength={8}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 text-slate-600 hover:text-slate-900 p-1 cursor-pointer"
                title={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
              >
                {showPassword ? (
                  <IoEyeOutline className="w-5 h-5 text-slate-700" />
                ) : (
                  <IoEyeOffOutline className="w-5 h-5 text-slate-700" />
                )}
              </button>
            </div>
            <p className="text-[11px] text-slate-500 mt-1">
              Al menos 8 caracteres
            </p>
          </div>

          {/* Botón Crear tu cuenta matching image_299b8aca.png */}
          <div className="pt-3">
            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-3.5 bg-[#1b4d3e] hover:bg-[#163f35] active:bg-[#12332b] text-white font-bold rounded-lg text-sm sm:text-base shadow-sm transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {isLoading ? 'Creando tu cuenta...' : 'Crear tu cuenta'}
            </button>
          </div>

          {/* Link ¿Ya tienes cuenta? Inicia sesión matching image_299b8aca.png */}
          <div className="text-center pt-2">
            <button
              type="button"
              onClick={onNavigateToLogin}
              className="text-xs sm:text-sm text-slate-700 hover:text-slate-950 font-medium cursor-pointer transition-colors"
            >
              ¿Ya tienes cuenta? <span className="text-[#1b4d3e] font-semibold underline">Inicia sesión</span>
            </button>
          </div>
        </form>
          </div>
        </section>
      </div>
    </main>
  );
};

import React, { useState } from 'react';
import { 
  IoEyeOutline, 
  IoEyeOffOutline, 
  IoCheckmarkOutline, 
  IoShieldCheckmarkOutline 
} from 'react-icons/io5';

interface RegisterViewProps {
  onSuccess: () => void;
  onGoToLogin: () => void;
}

export const RegisterView: React.FC<RegisterViewProps> = ({
  onSuccess,
  onGoToLogin,
}) => {
  const [storeName, setStoreName] = useState('demon1');
  const [username, setUsername] = useState('demon1');
  const [rubro, setRubro] = useState('Construcción');
  const [whatsapp, setWhatsapp] = useState('963793190');
  const [personalPhone, setPersonalPhone] = useState('963793190');
  const [country, setCountry] = useState('Perú');
  const [email, setEmail] = useState('asoranaperu@gmail.com');
  const [password, setPassword] = useState('cdZp89CkLFdrYH9');
  const [showPassword, setShowPassword] = useState(false);
  const [referralCode, setReferralCode] = useState('');
  const [acceptTerms, setAcceptTerms] = useState(true);
  const [acceptNewsletter, setAcceptNewsletter] = useState(false);
  const [isCaptchaVerified, setIsCaptchaVerified] = useState(true);
  const [whatsappVerified, setWhatsappVerified] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSuccess();
  };

  return (
    <div className="min-h-screen bg-white flex flex-col justify-center items-center py-10 px-4 sm:px-6">
      <div className="w-full max-w-sm">
        <h1 className="text-2xl font-bold text-slate-900 mb-6">
          Crea tu cuenta gratis
        </h1>

        <form onSubmit={handleSubmit} className="space-y-4 text-xs font-medium text-slate-800">
          {/* Nombre del comercio */}
          <div>
            <label className="block mb-1.5 font-bold text-slate-700">
              Nombre del comercio <span className="text-emerald-600 font-bold">*</span>
            </label>
            <input
              type="text"
              value={storeName}
              onChange={(e) => {
                setStoreName(e.target.value);
                setUsername(e.target.value.toLowerCase().replace(/\s+/g, ''));
              }}
              className="w-full px-3 py-2.5 bg-[#edf2f7] rounded-md border border-transparent focus:border-slate-300 focus:bg-white text-sm text-slate-900 outline-none transition-all"
              required
            />
          </div>

          {/* Nombre de usuario */}
          <div>
            <label className="block mb-1.5 font-bold text-slate-700">
              Nombre de usuario <span className="text-emerald-600 font-bold">*</span>
            </label>
            <div className="flex rounded-md overflow-hidden bg-[#edf2f7] border border-transparent focus-within:border-slate-300 focus-within:bg-white">
              <span className="inline-flex items-center px-3 text-xs text-slate-600 bg-slate-200/70 border-r border-slate-200 font-medium">
                https://lidini.app/
              </span>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full px-3 py-2 text-sm text-slate-900 bg-transparent outline-none"
                required
              />
            </div>
          </div>

          {/* Rubro del comercio */}
          <div>
            <label className="block mb-1.5 font-bold text-slate-700">
              Rubro del comercio <span className="text-emerald-600 font-bold">*</span>
            </label>
            <select
              value={rubro}
              onChange={(e) => setRubro(e.target.value)}
              className="w-full px-3 py-2.5 bg-[#edf2f7] rounded-md border border-transparent focus:border-slate-300 focus:bg-white text-sm text-slate-900 outline-none cursor-pointer"
            >
              <option value="Construcción">Construcción</option>
              <option value="Moda y accesorios">Moda y accesorios</option>
              <option value="Gastronomía y Bebidas">Gastronomía y Bebidas</option>
              <option value="Tecnología">Tecnología</option>
              <option value="Belleza y Cuidado Personal">Belleza y Cuidado Personal</option>
              <option value="Hogar y Decoración">Hogar y Decoración</option>
              <option value="Otros">Otros</option>
            </select>
          </div>

          {/* WhatsApp */}
          <div>
            <label className="block mb-1.5 font-bold text-slate-700">
              WhatsApp donde recibirás los pedidos <span className="text-emerald-600 font-bold">*</span>
            </label>
            <div className="flex gap-2">
              <div className="flex items-center flex-1 bg-[#edf2f7] rounded-md px-2.5 py-1.5 border border-transparent focus-within:border-slate-300 focus-within:bg-white">
                <span className="flex items-center gap-1 text-xs text-slate-700 mr-2 border-r border-slate-300 pr-2 font-medium">
                  🇵🇪 +51 <span className="text-[10px]">▼</span>
                </span>
                <input
                  type="text"
                  value={whatsapp}
                  onChange={(e) => setWhatsapp(e.target.value)}
                  className="w-full bg-transparent text-sm text-slate-900 outline-none"
                  placeholder="Número de WhatsApp"
                  required
                />
              </div>
              <button
                type="button"
                onClick={() => setWhatsappVerified(true)}
                className="px-3 py-2 bg-[#1b4d3e] text-white text-xs font-semibold rounded hover:bg-[#164034] transition-colors cursor-pointer"
              >
                {whatsappVerified ? '✓ Listo' : 'Comprobar'}
              </button>
            </div>
          </div>

          {/* Teléfono personal */}
          <div>
            <label className="block mb-1 font-bold text-slate-700">
              Telefono personal <span className="text-emerald-600 font-bold">*</span>
            </label>
            <div className="flex items-center bg-[#edf2f7] rounded-md px-2.5 py-2 border border-transparent focus-within:border-slate-300 focus-within:bg-white">
              <span className="flex items-center gap-1 text-xs text-slate-700 mr-2 border-r border-slate-300 pr-2 font-medium">
                🇦🇷 +54 <span className="text-[10px]">▼</span>
              </span>
              <input
                type="text"
                value={personalPhone}
                onChange={(e) => setPersonalPhone(e.target.value)}
                className="w-full bg-transparent text-sm text-slate-900 outline-none"
                placeholder="Teléfono personal"
                required
              />
            </div>
            <p className="mt-1 text-[11px] text-slate-500 font-normal">
              Este telefono puede ser igual que el del comercio
            </p>
          </div>

          {/* País */}
          <div>
            <label className="block mb-1.5 font-bold text-slate-700">
              Pais <span className="text-emerald-600 font-bold">*</span>
            </label>
            <select
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              className="w-full px-3 py-2.5 bg-[#edf2f7] rounded-md border border-transparent focus:border-slate-300 focus:bg-white text-sm text-slate-900 outline-none cursor-pointer"
            >
              <option value="Perú">Perú</option>
              <option value="Argentina">Argentina</option>
              <option value="Colombia">Colombia</option>
              <option value="Chile">Chile</option>
              <option value="México">México</option>
              <option value="España">España</option>
            </select>
          </div>

          {/* E-mail */}
          <div>
            <label className="block mb-1.5 font-bold text-slate-700">
              E-mail <span className="text-emerald-600 font-bold">*</span>
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2.5 bg-[#edf2f7] rounded-md border border-transparent focus:border-slate-300 focus:bg-white text-sm text-slate-900 outline-none"
              required
            />
          </div>

          {/* Contraseña */}
          <div>
            <label className="block mb-1.5 font-bold text-slate-700">
              Contraseña <span className="text-emerald-600 font-bold">*</span>
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3 py-2.5 bg-[#edf2f7] rounded-md border border-transparent focus:border-slate-300 focus:bg-white text-sm text-slate-900 outline-none pr-10"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-700 cursor-pointer"
              >
                {showPassword ? <IoEyeOffOutline className="w-4 h-4" /> : <IoEyeOutline className="w-4 h-4" />}
              </button>
            </div>
            <p className="mt-1 text-[11px] text-slate-500 font-normal">
              Al menos 8 caracteres
            </p>
          </div>

          {/* Código de referido */}
          <div>
            <label className="block mb-1.5 font-bold text-slate-700">
              Código de referido (opcional)
            </label>
            <input
              type="text"
              value={referralCode}
              onChange={(e) => setReferralCode(e.target.value)}
              placeholder="LIDINI.mitienda"
              className="w-full px-3 py-2.5 bg-[#edf2f7] rounded-md border border-transparent focus:border-slate-300 focus:bg-white text-sm text-slate-900 placeholder:text-slate-400 outline-none"
            />
            <p className="mt-1 text-[11px] text-slate-500 font-normal">
              Si otra tienda te invitó, ingresa su código de referido. Ej: LIDINI.mitienda
            </p>
          </div>

          {/* Terms checkbox */}
          <div className="pt-2 space-y-3">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={acceptTerms}
                onChange={(e) => setAcceptTerms(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded text-[#1b4d3e] focus:ring-[#1b4d3e] border-slate-300 accent-[#1b4d3e]"
              />
              <span className="text-xs text-slate-700 font-semibold leading-snug">
                Acepto las Condiciones del Servicio y las Políticas de Privacidad
              </span>
            </label>

            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={acceptNewsletter}
                onChange={(e) => setAcceptNewsletter(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded text-[#1b4d3e] focus:ring-[#1b4d3e] border-slate-300 accent-[#1b4d3e]"
              />
              <span className="text-xs text-slate-600 font-normal leading-snug">
                Acepto recibir información sobre Lidini
              </span>
            </label>
          </div>

          {/* ReCaptcha mock */}
          <div className="pt-2">
            <span className="block text-xs font-bold text-slate-700 mb-1">Validación</span>
            <div 
              onClick={() => setIsCaptchaVerified(!isCaptchaVerified)}
              className="border border-slate-200 rounded-md p-3 bg-white shadow-sm flex items-center justify-between cursor-pointer max-w-[280px]"
            >
              <div className="flex items-center gap-3">
                <div className={`w-6 h-6 rounded border flex items-center justify-center transition-colors ${
                  isCaptchaVerified ? 'bg-emerald-600 border-emerald-600 text-white' : 'border-slate-300 bg-white'
                }`}>
                  {isCaptchaVerified && <IoCheckmarkOutline className="w-4 h-4 stroke-[3]" />}
                </div>
                <span className="text-xs font-semibold text-slate-800">No soy un robot</span>
              </div>
              <div className="flex flex-col items-center">
                <IoShieldCheckmarkOutline className="w-6 h-6 text-blue-500" />
                <span className="text-[8px] text-slate-400">reCAPTCHA</span>
              </div>
            </div>
          </div>

          {/* Submit button */}
          <div className="pt-4">
            <button
              type="submit"
              className="w-full py-3 bg-[#1b4d3e] hover:bg-[#164034] text-white font-bold text-sm rounded-md transition-colors shadow-sm cursor-pointer"
            >
              Crear tu cuenta
            </button>
          </div>

          <div className="text-center pt-2">
            <button
              type="button"
              onClick={onGoToLogin}
              className="text-xs text-slate-600 hover:text-slate-900 transition-colors font-medium cursor-pointer"
            >
              ¿Ya tienes cuenta? <span className="font-bold underline">Inicia sesión</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

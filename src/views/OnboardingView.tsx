import React, { useState } from 'react';
import { LidiniLogo } from '../components/Header';
import { colorPalette } from '../mockData';
import { StoreSettings } from '../types';
import { IoCheckmarkOutline, IoAddOutline, IoCloseOutline } from 'react-icons/io5';

interface OnboardingViewProps {
  settings: StoreSettings;
  onUpdateSettings: (newSettings: Partial<StoreSettings>) => void;
  onFinish: () => void;
  onSkip: () => void;
}

export const OnboardingView: React.FC<OnboardingViewProps> = ({
  settings,
  onUpdateSettings,
  onFinish,
  onSkip,
}) => {
  const [deviceMode, setDeviceMode] = useState<'escritorio' | 'movil'>('escritorio');
  const [showToast, setShowToast] = useState(true);
  const [businessName, setBusinessName] = useState(settings.businessName);
  const [description, setDescription] = useState(settings.description);
  const [category, setCategory] = useState(settings.category);
  const [selectedColor, setSelectedColor] = useState(settings.primaryColor);

  const handleSave = () => {
    onUpdateSettings({
      businessName,
      description,
      category,
      primaryColor: selectedColor,
    });
    onFinish();
  };

  return (
    <div className="min-h-screen bg-white">
      {/* Top Header */}
      <header className="border-b border-slate-200 px-6 py-4 flex items-center justify-between">
        <LidiniLogo size={30} />
        <div className="flex items-center gap-3">
          <button
            onClick={onSkip}
            className="px-5 py-2.5 text-base font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer"
          >
            Omitir
          </button>
          <button
            onClick={handleSave}
            className="px-5 py-2.5 text-base font-bold text-white bg-[#1b4d3e] hover:bg-[#164034] rounded-md transition-colors shadow-sm cursor-pointer"
          >
            Guardar
          </button>
        </div>
      </header>

      {/* Toast Notification */}
      {showToast && (
        <div className="fixed top-5 right-5 z-50 bg-[#16a34a] text-white px-4 py-3 rounded-lg shadow-xl flex items-start gap-3 text-sm max-w-sm animate-fade-in">
          <div className="w-5 h-5 rounded-full bg-white/20 flex items-center justify-center shrink-0 mt-0.5">
            <IoCheckmarkOutline className="w-4 h-4 text-white stroke-[3]" />
          </div>
          <div className="flex-1">
            <div className="font-bold text-base">Inicio de sesión correcto</div>
            <div className="text-white/90 text-sm">Hola {settings.email || 'asoranaperu@gmail.com'}! 👋</div>
          </div>
          <button
            onClick={() => setShowToast(false)}
            className="text-white/80 hover:text-white cursor-pointer ml-2"
          >
            <IoCloseOutline className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main Content */}
      <main className="max-w-4xl mx-auto px-6 py-8">
        <h1 className="text-[28px] sm:text-3xl md:text-4xl font-bold text-slate-900 mb-6 leading-tight">
          Personaliza tu cuenta Lidini
        </h1>

        {/* Device toggle */}
        <div className="flex items-center gap-1.5 mb-6">
          <button
            onClick={() => setDeviceMode('escritorio')}
            className={`px-4 py-2 text-base font-semibold rounded-lg transition-colors cursor-pointer ${
              deviceMode === 'escritorio'
                ? 'bg-[#1b4d3e] text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            Escritorio
          </button>
          <button
            onClick={() => setDeviceMode('movil')}
            className={`px-4 py-2 text-base font-semibold rounded-lg transition-colors cursor-pointer ${
              deviceMode === 'movil'
                ? 'bg-[#1b4d3e] text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            Móvil
          </button>
        </div>

        {/* Banner & Logo Upload Zone */}
        <div className="relative mb-16">
          {/* Banner Box */}
          <div className="w-full h-48 bg-[#edf2f7] border-2 border-dashed border-slate-300 rounded-lg flex flex-col items-center justify-center text-slate-600 hover:bg-[#e4ebf2] transition-colors cursor-pointer">
            <IoAddOutline className="w-6 h-6 mb-1 text-slate-700" />
            <span className="text-sm font-semibold">Subir imagen</span>
            <span className="text-xs text-slate-500">1120 x 224</span>
          </div>

          {/* Overlapping Logo Circle */}
          <div className="absolute -bottom-10 left-8">
            <div className="w-24 h-24 rounded-full bg-white border-2 border-dashed border-slate-300 shadow-md flex flex-col items-center justify-center text-slate-600 hover:bg-slate-50 transition-colors cursor-pointer">
              <IoAddOutline className="w-5 h-5 mb-0.5 text-slate-700" />
              <span className="text-xs font-semibold text-center leading-tight">Subir logo</span>
              <span className="text-[10px] text-slate-400">600 x 600</span>
            </div>
          </div>
        </div>

        {/* Form Fields */}
        <div className="space-y-6 max-w-xl">
          {/* Nombre de tu negocio */}
          <div>
            <label className="block text-sm sm:text-base font-bold text-slate-800 mb-1.5">
              Nombre de tu negocio <span className="text-emerald-600 font-bold">*</span>
            </label>
            <input
              type="text"
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-[#edf2f7] rounded-md border border-transparent focus:border-slate-300 focus:bg-white text-base text-slate-900 outline-none"
              required
            />
            <p className="mt-1 text-sm text-slate-500">Solo el nombre, sin slogan</p>
          </div>

          {/* Descripción */}
          <div>
            <label className="block text-xs font-bold text-slate-800 mb-1">
              Descripción <span className="text-emerald-600 font-bold">*</span>
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 bg-[#edf2f7] rounded-md border border-transparent focus:border-slate-300 focus:bg-white text-sm text-slate-900 outline-none"
              maxLength={256}
              required
            />
            <p className="mt-1 text-[11px] text-slate-500">Máximo 256 caracteres</p>
          </div>

          {/* Rubro al que perteneces */}
          <div>
            <label className="block text-xs font-bold text-slate-800 mb-1">
              Rubro al que perteneces <span className="text-emerald-600 font-bold">*</span>
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3 py-2 bg-[#edf2f7] rounded-md border border-transparent focus:border-slate-300 focus:bg-white text-sm text-slate-900 outline-none cursor-pointer"
            >
              <option value="">Selecciona un rubro</option>
              <option value="Moda y accesorios">Moda y accesorios</option>
              <option value="Gastronomía y Bebidas">Gastronomía y Bebidas</option>
              <option value="Construcción">Construcción</option>
              <option value="Tecnología">Tecnología</option>
              <option value="Belleza y Cuidado Personal">Belleza y Cuidado Personal</option>
            </select>
            <p className="mt-1 text-[11px] text-slate-500">
              Selecciona el rubro más acorde a tu actividad comercial
            </p>
          </div>

          {/* Color principal */}
          <div>
            <label className="block text-xs font-bold text-slate-800 mb-2">
              Color principal <span className="text-emerald-600 font-bold">*</span>
            </label>
            <div className="flex items-center gap-2 flex-wrap">
              {colorPalette.map((col) => {
                const isSelected = selectedColor === col.hex;
                return (
                  <button
                    key={col.hex}
                    type="button"
                    onClick={() => setSelectedColor(col.hex)}
                    style={{ backgroundColor: col.hex }}
                    className={`w-8 h-8 rounded-lg transition-transform cursor-pointer relative flex items-center justify-center ${
                      isSelected ? 'ring-2 ring-offset-2 ring-emerald-500 scale-110 shadow-md' : 'hover:scale-105'
                    }`}
                    title={col.name}
                  >
                    {isSelected && <IoCheckmarkOutline className="w-4 h-4 text-white stroke-[3]" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};

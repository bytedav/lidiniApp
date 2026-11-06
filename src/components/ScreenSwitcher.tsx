import React from 'react';
import { AppScreen } from '../types';
import { 
  IoGridOutline, 
  IoLogInOutline, 
  IoColorPaletteOutline,
  IoLaptopOutline,
  IoPhonePortraitOutline
} from 'react-icons/io5';

interface ScreenSwitcherProps {
  currentScreen: AppScreen;
  onSelectScreen: (screen: AppScreen) => void;
  deviceMode: 'laptop' | 'mobile';
  onToggleDeviceMode: (mode: 'laptop' | 'mobile') => void;
}

export const ScreenSwitcher: React.FC<ScreenSwitcherProps> = ({
  currentScreen,
  onSelectScreen,
  deviceMode,
  onToggleDeviceMode,
}) => {
  const screens: { id: AppScreen; label: string; icon: React.ReactNode }[] = [
    { id: 'dashboard', label: 'Panel Administrador', icon: <IoGridOutline className="w-3.5 h-3.5" /> },
    { id: 'login', label: 'Ingresa a tu cuenta', icon: <IoLogInOutline className="w-3.5 h-3.5" /> },
    { id: 'onboarding', label: 'Personaliza tu cuenta', icon: <IoColorPaletteOutline className="w-3.5 h-3.5" /> },
  ];

  return (
    <aside aria-label="Navegación de vistas" className="fixed bottom-3 left-1/2 -translate-x-1/2 z-50 bg-slate-900/95 text-white backdrop-blur-md px-3.5 py-1.5 rounded-full shadow-2xl border border-slate-700/80 flex items-center gap-2 text-xs max-w-[96vw] overflow-x-auto">
      {/* Device Mode Switcher */}
      <div className="flex items-center bg-slate-800/90 rounded-full p-0.5 border border-slate-700/60 shrink-0">
        <button
          type="button"
          onClick={() => onToggleDeviceMode('laptop')}
          className={`flex items-center gap-1 px-2.5 py-1 rounded-full font-bold text-[11px] transition-all cursor-pointer ${
            deviceMode === 'laptop'
              ? 'bg-emerald-500 text-slate-950 shadow-sm'
              : 'text-slate-300 hover:text-white'
          }`}
          title="Vista Laptop (Escritorio)"
        >
          <IoLaptopOutline className="w-3.5 h-3.5" />
          <span>Laptop</span>
        </button>
        <button
          type="button"
          onClick={() => onToggleDeviceMode('mobile')}
          className={`flex items-center gap-1 px-2.5 py-1 rounded-full font-bold text-[11px] transition-all cursor-pointer ${
            deviceMode === 'mobile'
              ? 'bg-emerald-500 text-slate-950 shadow-sm'
              : 'text-slate-300 hover:text-white'
          }`}
          title="Vista Móvil (Celular)"
        >
          <IoPhonePortraitOutline className="w-3.5 h-3.5" />
          <span>Móvil</span>
        </button>
      </div>

      <div className="h-4 w-px bg-slate-700 shrink-0" />

      {screens.map((screen) => {
        const isActive = currentScreen === screen.id;
        return (
          <button
            key={screen.id}
            onClick={() => onSelectScreen(screen.id)}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-full font-medium transition-all whitespace-nowrap cursor-pointer shrink-0 ${
              isActive
                ? 'bg-emerald-600 text-white shadow-sm font-semibold'
                : 'text-slate-300 hover:text-white hover:bg-slate-800'
            }`}
          >
            {screen.icon}
            <span>{screen.label}</span>
          </button>
        );
      })}
    </aside>
  );
};

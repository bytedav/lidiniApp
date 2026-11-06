import React from 'react';
import { AppScreen } from '../types';
import { 
  IoGridOutline, 
  IoPersonAddOutline, 
  IoLogInOutline, 
  IoColorPaletteOutline, 
  IoPhonePortraitOutline 
} from 'react-icons/io5';

interface ScreenSwitcherProps {
  currentScreen: AppScreen;
  onSelectScreen: (screen: AppScreen) => void;
}

export const ScreenSwitcher: React.FC<ScreenSwitcherProps> = ({
  currentScreen,
  onSelectScreen,
}) => {
  const screens: { id: AppScreen; label: string; icon: React.ReactNode }[] = [
    { id: 'dashboard', label: 'Panel Administrador', icon: <IoGridOutline className="w-3.5 h-3.5" /> },
    { id: 'register', label: 'Crea tu cuenta', icon: <IoPersonAddOutline className="w-3.5 h-3.5" /> },
    { id: 'login', label: 'Ingresa a tu cuenta', icon: <IoLogInOutline className="w-3.5 h-3.5" /> },
    { id: 'onboarding', label: 'Personaliza tu cuenta', icon: <IoColorPaletteOutline className="w-3.5 h-3.5" /> },
    { id: 'storefront', label: 'Vista de Tienda', icon: <IoPhonePortraitOutline className="w-3.5 h-3.5" /> },
  ];

  return (
    <aside aria-label="Navegación de vistas" className="fixed bottom-3 left-1/2 -translate-x-1/2 z-50 bg-slate-900/90 text-white backdrop-blur-md px-3 py-1.5 rounded-full shadow-2xl border border-slate-700/60 flex items-center gap-1.5 text-xs max-w-[95vw] overflow-x-auto">
      <span className="text-[10px] uppercase font-bold text-emerald-400 tracking-wider px-2 border-r border-slate-700 hidden sm:inline">
        Vistas Lidini
      </span>
      {screens.map((screen) => {
        const isActive = currentScreen === screen.id;
        return (
          <button
            key={screen.id}
            onClick={() => onSelectScreen(screen.id)}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-full font-medium transition-all whitespace-nowrap cursor-pointer ${
              isActive
                ? 'bg-emerald-600 text-white shadow-sm'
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

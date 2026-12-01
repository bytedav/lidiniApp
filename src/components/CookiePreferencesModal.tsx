import React, { useEffect, useState } from 'react';
import { IoCookieOutline } from './Icons';
import { notifyAction } from './ActionToast';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import { Switch } from './ui/switch';
import {
  CookiePreferences,
  loadCookiePreferences,
  saveCookiePreferences,
} from '../utils/cookiePreferences';

export interface CookiePreferencesModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export const CookiePreferencesModal: React.FC<CookiePreferencesModalProps> = ({
  open,
  onOpenChange,
}) => {
  const [prefs, setPrefs] = useState<CookiePreferences>(() => loadCookiePreferences());

  useEffect(() => {
    if (open) {
      setPrefs(loadCookiePreferences());
    }
  }, [open]);

  const handleSave = (
    nextValues: Pick<CookiePreferences, 'functional' | 'analytics' | 'marketing'>,
    toastMessage: string
  ) => {
    const saved = saveCookiePreferences(nextValues);
    setPrefs(saved);
    onOpenChange(false);
    notifyAction(toastMessage, 'success');
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[30rem] rounded-2xl p-5 sm:p-6 gap-4">
        <DialogHeader className="space-y-1.5 text-left">
          <div className="flex items-center gap-2.5">
            <div className="size-9 rounded-xl bg-[#ecfdf5] text-[#164e43] flex items-center justify-center shrink-0">
              <IoCookieOutline className="size-5" />
            </div>
            <div>
              <DialogTitle className="text-base sm:text-lg font-bold text-slate-900">
                Preferencias de cookies
              </DialogTitle>
              <DialogDescription className="text-xs sm:text-[0.8125rem] text-slate-500 leading-snug mt-0.5">
                Administra cómo usamos las cookies para tu sesión y experiencia en la plataforma.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/90 bg-white overflow-hidden">
          <div className="px-4 py-3 flex items-center justify-between gap-3 bg-slate-50/50">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <p className="text-sm font-semibold text-slate-900">Cookies esenciales</p>
                <Badge variant="primary" appearance="light" size="xs" className="rounded-full">
                  Siempre activas
                </Badge>
              </div>
              <p className="text-xs text-slate-500 mt-0.5 leading-snug">
                Necesarias para mantener tu sesión segura, autenticación y navegación básica.
              </p>
            </div>
            <Switch
              checked
              disabled
              aria-label="Cookies esenciales"
            />
          </div>

          <div className="px-4 py-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900">Cookies de funcionalidad</p>
              <p className="text-xs text-slate-500 mt-0.5 leading-snug">
                Recuerdan tus preferencias de interfaz, sonidos y filtros guardados.
              </p>
            </div>
            <Switch
              checked={prefs.functional}
              onCheckedChange={(checked) =>
                setPrefs((prev) => ({ ...prev, functional: checked }))
              }
              aria-label="Cookies de funcionalidad"
            />
          </div>

          <div className="px-4 py-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900">Cookies analíticas</p>
              <p className="text-xs text-slate-500 mt-0.5 leading-snug">
                Miden el uso y rendimiento general para mejorar las herramientas del panel.
              </p>
            </div>
            <Switch
              checked={prefs.analytics}
              onCheckedChange={(checked) =>
                setPrefs((prev) => ({ ...prev, analytics: checked }))
              }
              aria-label="Cookies analíticas"
            />
          </div>

          <div className="px-4 py-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900">Cookies de marketing</p>
              <p className="text-xs text-slate-500 mt-0.5 leading-snug">
                Permiten medir campañas promocionales y atribuciones de conversión.
              </p>
            </div>
            <Switch
              checked={prefs.marketing}
              onCheckedChange={(checked) =>
                setPrefs((prev) => ({ ...prev, marketing: checked }))
              }
              aria-label="Cookies de marketing"
            />
          </div>
        </div>

        <DialogFooter className="flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 pt-1">
          <div className="flex flex-col-reverse sm:flex-row gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                handleSave(
                  { functional: false, analytics: false, marketing: false },
                  'Solo se mantendrán las cookies esenciales'
                )
              }
              className="rounded-xl text-xs sm:text-[0.8125rem]"
            >
              Solo esenciales
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                handleSave(
                  { functional: true, analytics: true, marketing: true },
                  'Todas las cookies aceptadas'
                )
              }
              className="rounded-xl text-xs sm:text-[0.8125rem]"
            >
              Aceptar todas
            </Button>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={() =>
              handleSave(
                {
                  functional: prefs.functional,
                  analytics: prefs.analytics,
                  marketing: prefs.marketing,
                },
                'Preferencias de cookies guardadas'
              )
            }
            className="rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-xs sm:text-[0.8125rem]"
          >
            Guardar preferencias
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

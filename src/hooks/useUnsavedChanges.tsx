import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { UnsavedChangesModal } from '../components/UnsavedChangesModal';

export interface UnsavedGuard {
  /** ¿Hay cambios sin guardar en este formulario? */
  isDirty: () => boolean;
  /** Guarda los cambios. Devuelve false si falló (entonces NO se sale). */
  save?: () => Promise<boolean | void> | boolean | void;
  /** Se ejecuta al elegir "Descartar" (p. ej. restaurar el formulario). */
  discard?: () => void;
}

interface UnsavedChangesContextValue {
  registerGuard: (id: string, guard: UnsavedGuard) => () => void;
  notifyDirtyChange: () => void;
  /**
   * Ejecuta `proceed` de inmediato si no hay cambios pendientes;
   * si los hay, muestra el modal y ejecuta `proceed` solo si el usuario guarda o descarta.
   */
  requestLeave: (proceed: () => void, onCancel?: () => void) => void;
  hasUnsavedChanges: () => boolean;
  isAnyFormDirty: boolean;
}

const UnsavedChangesContext = createContext<UnsavedChangesContextValue | null>(null);

export const UnsavedChangesProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const guardsRef = useRef<Map<string, UnsavedGuard>>(new Map());
  const [pending, setPending] = useState<{ proceed: () => void; onCancel?: () => void } | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [dirtyVersion, setDirtyVersion] = useState(0);
  const isSavingRef = useRef(false);

  const dirtyGuards = () => Array.from(guardsRef.current.values()).filter((g) => g.isDirty());

  const notifyDirtyChange = useCallback(() => {
    setDirtyVersion((v) => v + 1);
  }, []);

  const registerGuard = useCallback((id: string, guard: UnsavedGuard) => {
    guardsRef.current.set(id, guard);
    setDirtyVersion((v) => v + 1);
    return () => {
      guardsRef.current.delete(id);
      setDirtyVersion((v) => v + 1);
    };
  }, []);

  const hasUnsavedChanges = useCallback(() => dirtyGuards().length > 0, []);
  const isAnyFormDirty = useMemo(
    () => Array.from(guardsRef.current.values()).some((g) => g.isDirty()),
    [dirtyVersion]
  );

  const requestLeave = useCallback((proceed: () => void, onCancel?: () => void) => {
    if (dirtyGuards().length === 0) {
      proceed();
      return;
    }
    setPending({ proceed, onCancel });
  }, []);

  // Aviso nativo del navegador al cerrar pestaña / recargar con cambios sin guardar.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (dirtyGuards().length === 0) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  const handleStay = useCallback(() => {
    if (isSavingRef.current) return;
    const current = pending;
    setPending(null);
    current?.onCancel?.();
  }, [pending]);

  const handleDiscard = useCallback(() => {
    const current = pending;
    if (!current || isSavingRef.current) return;
    dirtyGuards().forEach((g) => g.discard?.());
    setPending(null);
    current.proceed();
  }, [pending]);

  const handleSave = useCallback(async () => {
    const current = pending;
    if (!current || isSavingRef.current) return;
    isSavingRef.current = true;
    setIsSaving(true);
    try {
      for (const g of dirtyGuards()) {
        if (!g.save) continue;
        const ok = await g.save();
        if (ok === false) return; // falló el guardado: nos quedamos
      }
      setPending(null);
      current.proceed();
    } finally {
      isSavingRef.current = false;
      setIsSaving(false);
    }
  }, [pending]);

  const value = useMemo(
    () => ({ registerGuard, notifyDirtyChange, requestLeave, hasUnsavedChanges, isAnyFormDirty }),
    [registerGuard, notifyDirtyChange, requestLeave, hasUnsavedChanges, isAnyFormDirty]
  );

  return (
    <UnsavedChangesContext.Provider value={value}>
      {children}
      <UnsavedChangesModal
        open={!!pending}
        isSaving={isSaving}
        onStay={handleStay}
        onDiscard={handleDiscard}
        onSave={handleSave}
      />
    </UnsavedChangesContext.Provider>
  );
};

export const useUnsavedChanges = (): UnsavedChangesContextValue => {
  const ctx = useContext(UnsavedChangesContext);
  if (!ctx) throw new Error('useUnsavedChanges debe usarse dentro de <UnsavedChangesProvider>');
  return ctx;
};

/**
 * Registra un formulario como "con cambios sin guardar".
 * Mientras isDirty sea true, cualquier salida protegida con requestLeave mostrará el modal.
 */
export const useUnsavedGuard = (guard: { isDirty: boolean; save?: UnsavedGuard['save']; discard?: UnsavedGuard['discard'] }) => {
  const { registerGuard, notifyDirtyChange } = useUnsavedChanges();
  const id = useId();
  const latest = useRef(guard);
  latest.current = guard;

  useEffect(
    () =>
      registerGuard(id, {
        isDirty: () => latest.current.isDirty,
        save: () => latest.current.save?.(),
        discard: () => latest.current.discard?.(),
      }),
    [id, registerGuard]
  );

  useEffect(() => {
    notifyDirtyChange();
  }, [guard.isDirty, notifyDirtyChange]);
};

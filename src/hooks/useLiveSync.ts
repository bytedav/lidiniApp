import { useEffect, useRef } from 'react';
import { supabase } from '../utils/supabase';
import { getClientAuthHeader } from '../services/storeService';

export interface LiveTable {
  table: string;
  /** Filtro de Realtime, p. ej. `storeId=eq.<uuid>`. Sin filtro, RLS decide qué filas llegan. */
  filter?: string;
}

interface UseLiveSyncOptions {
  /** Si es false no se abre canal ni se hace polling. */
  enabled: boolean;
  /** Nombre único del canal (p. ej. `catalog-<storeId>`). */
  channelName: string;
  tables: LiveTable[];
  /** Función que vuelve a consultar los datos (AJAX). Siempre se usa la versión más reciente. */
  onSync: () => void | Promise<void>;
  /** Polling cuando Realtime NO está conectado (ms). */
  pollMs?: number;
  /** Polling de seguridad cuando Realtime SÍ está conectado (ms). */
  safetyPollMs?: number;
  /** Agrupa ráfagas de eventos (guardar un producto genera varios) en una sola consulta (ms). */
  debounceMs?: number;
  /** Consulta inmediata al montar (por defecto sí). */
  syncOnMount?: boolean;
  /** Cuando es true, pausa el polling periódico (p. ej. porque SSE ya está conectado). */
  paused?: boolean;
  /** Si es false, no abre canal de Supabase Realtime aunque haya tablas (por defecto true si tables.length > 0). */
  realtimeEnabled?: boolean;
  /** Cambia este valor para forzar la recreación del canal (rara vez necesario). */
  deps?: ReadonlyArray<unknown>;
}

/**
 * Mantiene los datos en vivo sin recargar la página:
 *  1. Realtime de Supabase (postgres_changes) con debounce para agrupar ráfagas.
 *  2. Polling de respaldo: rápido si Realtime no conecta, pausable cuando SSE está vivo.
 *  3. Re-sincroniza al volver a la pestaña, al recuperar el foco, al volver la red
 *     y al reconectar el canal.
 */
export function useLiveSync({
  enabled,
  channelName,
  tables,
  onSync,
  pollMs = 8000,
  safetyPollMs = 30000,
  debounceMs = 350,
  syncOnMount = true,
  paused = false,
  realtimeEnabled,
  deps = [],
}: UseLiveSyncOptions): void {
  const syncRef = useRef(onSync);
  syncRef.current = onSync;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  const tablesKey = JSON.stringify(tables);
  const shouldOpenRealtime = (realtimeEnabled ?? tables.length > 0) && tables.length > 0;

  useEffect(() => {
    if (!enabled) return;

    let disposed = false;
    let connected = false;
    let hadFirstSubscribe = false;
    let debounceTimer: number | undefined;
    let pollTimer: number | undefined;
    let lastRunAt = 0;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    const wakeCooldownMs = Math.max(4000, Math.min(15000, Math.floor(pollMs / 2)));

    const run = () => {
      if (disposed) return;
      lastRunAt = Date.now();
      try {
        const r = syncRef.current();
        if (r && typeof (r as Promise<void>).catch === 'function') {
          (r as Promise<void>).catch((e) => console.warn('Sincronización en vivo falló:', e));
        }
      } catch (e) {
        console.warn('Sincronización en vivo falló:', e);
      }
    };

    const runDebounced = () => {
      if (disposed) return;
      window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(run, debounceMs);
    };

    const runIfVisible = () => {
      if (document.visibilityState === 'visible') run();
    };

    const runOnWake = () => {
      if (disposed || pausedRef.current) return;
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastRunAt < wakeCooldownMs) return;
      run();
    };

    const schedulePoll = () => {
      window.clearTimeout(pollTimer);
      if (disposed || pausedRef.current || connected) return;
      pollTimer = window.setTimeout(() => {
        if (!disposed && !pausedRef.current && !connected) {
          runIfVisible();
        }
        schedulePoll();
      }, pollMs);
    };

    document.addEventListener('visibilitychange', runOnWake);
    window.addEventListener('focus', runOnWake);
    window.addEventListener('online', run);

    const open = async () => {
      if (!shouldOpenRealtime) return;
      // Asegura que Realtime use el token de la sesión actual sin competir por el lock interno de Supabase.
      try {
        const authHdr = await getClientAuthHeader();
        const token = authHdr.replace(/^Bearer\s+/i, '').trim();
        if (token) supabase.realtime.setAuth(token);
      } catch {
        /* sin sesión: el polling cubre */
      }
      if (disposed) return;

      try {
        let ch = supabase.channel(channelName);
        for (const t of tables) {
          const cfg: Record<string, string> = { event: '*', schema: 'public', table: t.table };
          if (t.filter) cfg.filter = t.filter;
          ch = ch.on('postgres_changes' as any, cfg as any, runDebounced);
        }
        channel = ch.subscribe((status: string) => {
          if (disposed) return;
          if (status === 'SUBSCRIBED') {
            connected = true;
            window.clearTimeout(pollTimer);
            // Al reconectar pudo perderse algo: se vuelve a consultar.
            if (hadFirstSubscribe) run();
            hadFirstSubscribe = true;
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            connected = false;
            schedulePoll();
          }
        });
      } catch (e) {
        console.warn('Realtime no disponible; se usa polling:', e);
        connected = false;
        schedulePoll();
      }
    };

    if (syncOnMount) run(); // consulta inicial
    schedulePoll();
    void open();

    return () => {
      disposed = true;
      window.clearTimeout(debounceTimer);
      window.clearTimeout(pollTimer);
      document.removeEventListener('visibilitychange', runOnWake);
      window.removeEventListener('focus', runOnWake);
      window.removeEventListener('online', run);
      if (channel) supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, paused, shouldOpenRealtime, channelName, tablesKey, pollMs, safetyPollMs, debounceMs, ...deps]);
}

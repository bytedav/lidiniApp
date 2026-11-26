import type {
  AccessibleBusinessSummary, BalanceTransaction, Order, Product,
  StoreCreationQuota, StoreSettings, StoreVisit, TeamModulesConfig,
} from '../types';

const STORAGE_KEY = 'lidini:boot-snapshot:v1';
const SCHEMA_VERSION = 1;
const MAX_AGE_MS = 12 * 60 * 60 * 1000;
const MAX_CHARS = 1_200_000;
const SAVE_DEBOUNCE_MS = 800;
const CURRENT_BUILD_ID = typeof __APP_BUILD_ID__ !== 'undefined' ? __APP_BUILD_ID__ : 'dev';

// Nunca se persisten en el navegador (secretos / datos de terceros)
const OMITTED_SETTINGS_KEYS = ['apiKeys', 'billingCards', 'members', 'integrations', 'mayaNumbers', 'transactions'] as const;

export interface BootSnapshot {
  v: number; buildId: string; savedAt: number;
  userId: string; slug: string;
  settings: StoreSettings; subscription: unknown; balance: number;
  teamModules: TeamModulesConfig; isUserAdmin: boolean; userAccountEmail: string;
  userBusinesses: AccessibleBusinessSummary[]; storeCreationQuota: StoreCreationQuota | null;
  // Solo existen si esa sección ya estaba cargada al guardar (nunca un "[]" que significaba "no cargado")
  products?: Product[]; categories?: string[]; orders?: Order[];
  visits?: StoreVisit[]; transactions?: BalanceTransaction[];
}
export type BootSnapshotInput = Omit<BootSnapshot, 'v' | 'buildId' | 'savedAt'>;

let memo: { value: BootSnapshot | null } | null = null;
let pendingGetter: (() => BootSnapshotInput | null) | null = null;
let saveTimer: number | null = null;
let listenersAttached = false;

const store = (): Storage | null => { try { return window.sessionStorage; } catch { return null; } };

export function readBootSnapshot(): BootSnapshot | null {
  if (memo) return memo.value;
  let value: BootSnapshot | null = null;
  try {
    const raw = store()?.getItem(STORAGE_KEY);
    if (raw) {
      const p = JSON.parse(raw) as BootSnapshot;
      if (p && p.v === SCHEMA_VERSION && p.buildId === CURRENT_BUILD_ID &&
          Date.now() - Number(p.savedAt || 0) < MAX_AGE_MS &&
          p.userId && p.slug && p.settings?.username === p.slug) value = p;
      else store()?.removeItem(STORAGE_KEY);
    }
  } catch { store()?.removeItem(STORAGE_KEY); }
  memo = { value };
  return value;
}

export function clearBootSnapshot(): void {
  memo = { value: null };
  pendingGetter = null;
  if (saveTimer !== null) { window.clearTimeout(saveTimer); saveTimer = null; }
  try { store()?.removeItem(STORAGE_KEY); } catch {}
}

function serialize(input: BootSnapshotInput): string {
  const copy: Record<string, unknown> = { ...(input.settings as any) };
  for (const k of OMITTED_SETTINGS_KEYS) delete copy[k];
  const snap: BootSnapshot = {
    ...input, v: SCHEMA_VERSION, buildId: CURRENT_BUILD_ID, savedAt: Date.now(),
    settings: copy as unknown as StoreSettings,
    products: input.products?.slice(0, 150), orders: input.orders?.slice(0, 30),
    transactions: input.transactions?.slice(0, 30), visits: input.visits?.slice(0, 60),
  };
  let json = JSON.stringify(snap);
  const drops: Array<(s: BootSnapshot) => void> = [
    (s) => delete s.transactions, (s) => delete s.visits, (s) => delete s.orders,
    (s) => { if (s.products) s.products = s.products.slice(0, 40); },
    (s) => { delete s.products; delete s.categories; },
  ];
  for (const d of drops) { if (json.length <= MAX_CHARS) break; d(snap); json = JSON.stringify(snap); }
  return json;
}

export function writeBootSnapshot(input: BootSnapshotInput): void {
  const s = store();
  if (!s || !input.userId || !input.slug) return;
  try { const json = serialize(input); if (json.length <= MAX_CHARS) s.setItem(STORAGE_KEY, json); } catch {}
}

function flushNow(): void {
  if (saveTimer !== null) { window.clearTimeout(saveTimer); saveTimer = null; }
  const g = pendingGetter; pendingGetter = null;
  const input = g?.(); if (input) writeBootSnapshot(input);
}

export function scheduleBootSnapshotSave(getter: () => BootSnapshotInput | null): void {
  if (typeof window === 'undefined') return;
  if (!listenersAttached) {
    listenersAttached = true;
    window.addEventListener('pagehide', flushNow);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushNow(); });
  }
  pendingGetter = getter;
  if (saveTimer !== null) window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(flushNow, SAVE_DEBOUNCE_MS);
}

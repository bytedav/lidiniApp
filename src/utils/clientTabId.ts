const fallbackId = () =>
  `tab_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;

export const CLIENT_TAB_ID: string =
  typeof globalThis !== 'undefined' &&
  globalThis.crypto &&
  typeof globalThis.crypto.randomUUID === 'function'
    ? globalThis.crypto.randomUUID()
    : fallbackId();

/**
 * Utilidad compartida (frontend + backend) para resolver URLs públicas
 * utilizables desde proyectos externos, navegadores y clientes MCP.
 */

export function normalizePublicIntegrationOrigin(rawUrl?: string | null): string {
  const clean = String(rawUrl || '').trim().replace(/\/+$/, '');
  if (!clean) return 'https://app.lidini.com';

  try {
    const parsed = new URL(clean);
    if (
      parsed.hostname.startsWith('ais-dev-') &&
      parsed.hostname.endsWith('.run.app')
    ) {
      parsed.hostname = `ais-pre-${parsed.hostname.slice('ais-dev-'.length)}`;
    }
    return parsed.origin.replace(/\/+$/, '');
  } catch {
    return clean;
  }
}

export function getAiStudioOriginCounterpart(rawOrigin?: string | null): string | null {
  const clean = String(rawOrigin || '').trim().replace(/\/+$/, '');
  if (!clean) return null;

  try {
    const parsed = new URL(clean);
    if (!parsed.hostname.endsWith('.run.app')) return null;
    if (parsed.hostname.startsWith('ais-dev-')) {
      parsed.hostname = `ais-pre-${parsed.hostname.slice('ais-dev-'.length)}`;
      return parsed.origin;
    }
    if (parsed.hostname.startsWith('ais-pre-')) {
      parsed.hostname = `ais-dev-${parsed.hostname.slice('ais-pre-'.length)}`;
      return parsed.origin;
    }
    return null;
  } catch {
    return null;
  }
}

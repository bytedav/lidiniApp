const SYMBOLS: Record<string, string> = { PEN: 'S/', USD: 'US$', EUR: '€' };

const nf = new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function money(value: number, currency: string): string {
  const symbol = SYMBOLS[(currency || '').toUpperCase()] ?? '$';
  return `${symbol} ${nf.format(value)}`;
}

export function dateTime(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const date = d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const time = d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: true });
  return `${date}, ${time}`;
}

/** Deja solo dígitos para armar el enlace de WhatsApp. */
export function waDigits(phone: string): string {
  return (phone || '').replace(/\D/g, '');
}

/** Valida que una URL externa use http(s) antes de usarla en href/src. */
export function safeHttpUrl(url: string | null | undefined): string | null {
  const trimmed = (url || '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

/** Valida que una URL de imagen use http(s) o data:image segura (sin SVG). */
export function safeImageUrl(url: string | null | undefined): string | null {
  const trimmed = (url || '').trim();
  if (!trimmed) return null;
  if (/^data:image\/(png|jpe?g|webp|gif);base64,[a-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }
  return safeHttpUrl(trimmed);
}

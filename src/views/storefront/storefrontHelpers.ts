import { formatPriceNumber } from '../../utils/formatMoney';

export interface CountryOption {
  name: string;
  code: string;
  dial: string;
}

export const STOREFRONT_COUNTRIES: CountryOption[] = [
  { name: 'Perú', code: 'PE', dial: '+51' },
  { name: 'Colombia', code: 'CO', dial: '+57' },
  { name: 'México', code: 'MX', dial: '+52' },
  { name: 'Chile', code: 'CL', dial: '+56' },
  { name: 'Ecuador', code: 'EC', dial: '+593' },
  { name: 'Argentina', code: 'AR', dial: '+54' },
  { name: 'Bolivia', code: 'BO', dial: '+591' },
  { name: 'España', code: 'ES', dial: '+34' },
  { name: 'Estados Unidos', code: 'US', dial: '+1' },
];

export const PERU_REGIONS = [
  'Amazonas',
  'Áncash',
  'Apurímac',
  'Arequipa',
  'Ayacucho',
  'Cajamarca',
  'Callao',
  'Cusco',
  'Huancavelica',
  'Huánuco',
  'Ica',
  'Junín',
  'La Libertad',
  'Lambayeque',
  'Lima',
  'Loreto',
  'Madre de Dios',
  'Moquegua',
  'Pasco',
  'Piura',
  'Puno',
  'San Martín',
  'Tacna',
  'Tumbes',
  'Ucayali',
];

export function getCurrencySymbol(currency?: string | null): string {
  const code = String(currency || 'PEN').toUpperCase();
  if (code === 'PEN') return 'S/ ';
  if (code === 'USD') return '$';
  if (code === 'EUR') return '€';
  if (code === 'MXN') return 'MX$';
  if (code === 'COP') return 'COP ';
  if (code === 'CLP') return 'CLP ';
  if (code === 'ARS') return 'ARS ';
  if (code === 'BOB') return 'Bs ';
  return `${code} `;
}

export function formatStorefrontMoney(
  amount: number | string | null | undefined,
  currency?: string | null,
  hideDecimals = false
): string {
  return `${getCurrencySymbol(currency)}${formatPriceNumber(amount, { hideDecimals })}`;
}

export function splitFullName(fullName?: string | null): { firstName: string; lastName: string } {
  const clean = String(fullName || '').trim();
  if (!clean) return { firstName: '', lastName: '' };
  const parts = clean.split(/\s+/);
  if (parts.length === 1) return { firstName: parts[0], lastName: '' };
  return {
    firstName: parts[0],
    lastName: parts.slice(1).join(' '),
  };
}

export function joinFullName(firstName: string, lastName: string): string {
  return [firstName.trim(), lastName.trim()].filter(Boolean).join(' ');
}

export function getCountryByDialOrName(countryName?: string | null): CountryOption {
  const clean = String(countryName || '').trim().toLowerCase();
  return (
    STOREFRONT_COUNTRIES.find((c) => c.name.toLowerCase() === clean) ||
    STOREFRONT_COUNTRIES[0]
  );
}

export function formatPhoneWithDial(rawInput: string, dial: string): string {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('+')) {
    const digits = trimmed.replace(/\D/g, '');
    return digits ? `+${digits}` : '';
  }
  const dialDigits = dial.replace(/\D/g, '');
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith(dialDigits) && digits.length >= dialDigits.length + 6) {
    return `+${digits}`;
  }
  return `+${dialDigits}${digits}`;
}

export function stripDialFromPhone(phone?: string | null, dial = '+51'): string {
  const clean = String(phone || '').trim();
  if (!clean) return '';
  const digits = clean.replace(/\D/g, '');
  const dialDigits = dial.replace(/\D/g, '');
  if (clean.startsWith(dial)) {
    return clean.slice(dial.length).trim();
  }
  if (digits.startsWith(dialDigits) && digits.length > dialDigits.length + 5) {
    return digits.slice(dialDigits.length);
  }
  return clean;
}

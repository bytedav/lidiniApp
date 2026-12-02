const twoDecimalFormatter = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const integerFormatter = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const optionalDecimalFormatter = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

export interface FormatPriceNumberOptions {
  /** Si es true y el monto es entero, omite ".00" (ej: 10,000 en vez de 10,000.00). */
  trimZeroDecimals?: boolean;
  /** Si es true, redondea sin decimales (ej: 10,000). */
  hideDecimals?: boolean;
}

/**
 * Formatea montos numéricos con separador de miles por coma y punto decimal (ej: 10,000.00 o 10,000).
 */
export function formatPriceNumber(
  amount: number | string | null | undefined,
  options: FormatPriceNumberOptions = {}
): string {
  const num = Number(amount ?? 0);
  const safe = Number.isFinite(num) ? num : 0;

  if (options.hideDecimals) {
    return integerFormatter.format(Math.round(safe));
  }

  if (options.trimZeroDecimals && Math.abs(safe - Math.round(safe)) < 0.005) {
    return integerFormatter.format(Math.round(safe));
  }

  return twoDecimalFormatter.format(safe);
}

/**
 * Formatea montos con hasta 2 decimales si existen (ej: 10,000 o 10,000.5).
 */
export function formatOptionalDecimalNumber(
  amount: number | string | null | undefined
): string {
  const num = Number(amount ?? 0);
  const safe = Number.isFinite(num) ? num : 0;
  return optionalDecimalFormatter.format(safe);
}

/**
 * Monetary utilities using integer minor units (paise: 1 INR = 100 paise).
 * Eliminates floating-point precision drift in financial totals and budgets.
 */

export function toPaise(amount: number | string): number {
  if (typeof amount === 'number') {
    if (!Number.isFinite(amount)) {
      throw new Error('Invalid monetary amount');
    }
    const str = amount.toFixed(2);
    return parseDecimalStringToPaise(str);
  }
  return parseDecimalStringToPaise(amount);
}

function parseDecimalStringToPaise(raw: string): number {
  const trimmed = raw.trim();
  if (!/^-?\d+(\.\d{1,2})?$/.test(trimmed)) {
    throw new Error('Amount must be a valid number with up to 2 decimal places');
  }
  const negative = trimmed.startsWith('-');
  const unsigned = negative ? trimmed.slice(1) : trimmed;
  const [wholePart, fracPart = ''] = unsigned.split('.');
  const paddedFrac = fracPart.padEnd(2, '0');
  const paise = Number(wholePart) * 100 + Number(paddedFrac);
  return negative ? -paise : paise;
}

export function paiseToRupees(paise: number): number {
  return Number((paise / 100).toFixed(2));
}

export function sumPaise(values: number[]): number {
  let total = 0;
  for (const val of values) {
    total += Math.trunc(val);
  }
  return total;
}

/**
 * Computes percentage as integer tenths or rounded 2-decimal percentage using integer arithmetic.
 * Returns e.g. 41.67 for 1250000 / 3000000.
 */
export function calculateUtilizationPercent(spentPaise: number, budgetPaise: number): number {
  if (budgetPaise <= 0) {
    return spentPaise > 0 ? 100 : 0;
  }
  // Basis points scaled by 100 for 2 decimal precision using integer math
  const scaled = Math.round((spentPaise * 10000) / budgetPaise);
  return scaled / 100;
}

export function formatCurrencyFromPaise(paise: number, currency = 'INR'): string {
  const major = paise / 100;
  const locale = currency === 'INR' ? 'en-IN' : 'en-US';
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(major);
}

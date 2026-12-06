const wholeAmountFormatter = new Intl.NumberFormat('en-PH', {
  maximumFractionDigits: 0,
});

export function parseMoneyToCentavos(value: string): number | null {
  const match = /^(\d+)(?:\.(\d{0,2}))?$/.exec(value.trim());
  if (!match) {
    return null;
  }

  const wholePesos = match[1].replace(/^0+(?=\d)/, '');
  const fraction = (match[2] ?? '').padEnd(2, '0');
  if (wholePesos.length > 14) {
    return null;
  }

  const centavos = BigInt(wholePesos) * 100n + BigInt(fraction);
  return centavos <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(centavos) : null;
}

export function formatCentavos(centavos: number): string {
  if (!Number.isSafeInteger(centavos)) {
    throw new RangeError('Currency amount must be a safe integer number of centavos.');
  }

  const digits = Math.abs(centavos).toString().padStart(3, '0');
  const wholePesos = Number(digits.slice(0, -2));
  const fraction = digits.slice(-2);
  const sign = centavos < 0 ? '-' : '';

  return `${sign}₱${wholeAmountFormatter.format(wholePesos)}.${fraction}`;
}

export function formatCurrency(amount: number): string {
  if (!Number.isFinite(amount)) {
    throw new RangeError('Currency amount must be finite.');
  }
  return formatCentavos(Math.round(amount * 100));
}

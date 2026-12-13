const RUPEES_INPUT_REGEX = /^\d+(?:\.\d{1,2})?$/;

export function formatINR(paise: number): string {
  const rupees = paise / 100;
  const hasFractionalPaise = paise % 100 !== 0;

  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: hasFractionalPaise ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(rupees);
}

export function rupeesToPaise(value: string): number | null {
  const trimmed = value.trim();
  if (!RUPEES_INPUT_REGEX.test(trimmed)) {
    return null;
  }

  const [wholePart = '0', decimalPart = ''] = trimmed.split('.');
  const paise = Number(wholePart) * 100 + Number(decimalPart.padEnd(2, '0'));
  return Number.isSafeInteger(paise) ? paise : null;
}

export function paiseToRupeesInput(paise: number): string {
  if (paise % 100 === 0) {
    return String(paise / 100);
  }
  return (paise / 100).toFixed(2);
}

/** Supported metric and imperial display units. Internal canonical storage is ALWAYS metres. */
export type DisplayUnit = 'm' | 'cm' | 'mm' | 'ft' | 'in' | 'ft-in';

export const DISPLAY_UNITS: ReadonlyArray<{ id: DisplayUnit; label: string; shortLabel: string }> = [
  { id: 'm', label: 'Metres', shortLabel: 'm' },
  { id: 'cm', label: 'Centimetres', shortLabel: 'cm' },
  { id: 'mm', label: 'Millimetres', shortLabel: 'mm' },
  { id: 'ft', label: 'Feet', shortLabel: 'ft' },
  { id: 'in', label: 'Inches', shortLabel: 'in' },
  { id: 'ft-in', label: 'Feet & Inches', shortLabel: 'ft′ in″' },
] as const;

export const METRES_PER_FOOT = 0.3048;
export const METRES_PER_INCH = 0.0254;
export const INCHES_PER_FOOT = 12;

export function isImperialUnit(unit: DisplayUnit): boolean {
  return unit === 'ft' || unit === 'in' || unit === 'ft-in';
}

export function metresToUnitValue(metres: number, unit: Exclude<DisplayUnit, 'ft-in'>): number {
  switch (unit) {
    case 'm':
      return metres;
    case 'cm':
      return metres * 100;
    case 'mm':
      return metres * 1000;
    case 'ft':
      return metres / METRES_PER_FOOT;
    case 'in':
      return metres / METRES_PER_INCH;
  }
}

export function unitValueToMetres(value: number, unit: Exclude<DisplayUnit, 'ft-in'>): number {
  switch (unit) {
    case 'm':
      return value;
    case 'cm':
      return value / 100;
    case 'mm':
      return value / 1000;
    case 'ft':
      return value * METRES_PER_FOOT;
    case 'in':
      return value * METRES_PER_INCH;
  }
}

/** Splits a metre measurement into signed feet and remaining inches. */
export function metresToFeetInches(metres: number): {
  sign: 1 | -1;
  feet: number;
  inches: number;
} {
  const sign: 1 | -1 = metres < 0 ? -1 : 1;
  const totalInches = Math.abs(metres) / METRES_PER_INCH;
  let feet = Math.floor(totalInches / INCHES_PER_FOOT);
  let inches = Math.round((totalInches - feet * INCHES_PER_FOOT) * 100) / 100;

  // Handle carry-over when rounding produces 12.00 in.
  if (inches >= INCHES_PER_FOOT) {
    feet += 1;
    inches = 0;
  }

  return { sign, feet, inches };
}

/** Converts feet + inches values back into canonical metres. */
export function feetInchesToMetres(feet: number, inches: number, sign: 1 | -1 = 1): number {
  const totalInches = Math.abs(feet) * INCHES_PER_FOOT + Math.abs(inches);
  return sign * totalInches * METRES_PER_INCH;
}

/** Parses human-entered feet/inches strings like `26' 3"`, `26ft 3.5in`, `26'`, or `30"`. */
export function parseFeetInchesString(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const isNegative = trimmed.startsWith('-');
  const body = isNegative ? trimmed.slice(1).trim() : trimmed;

  const ftInMatch = body.match(
    /^(\d+(?:\.\d+)?)\s*(?:'|ft|foot|feet)\s*(?:(\d+(?:\.\d+)?)\s*(?:"|in|inch|inches)?)?$/i,
  );
  if (ftInMatch) {
    const ft = Number(ftInMatch[1]);
    const inch = ftInMatch[2] ? Number(ftInMatch[2]) : 0;
    if (!Number.isFinite(ft) || !Number.isFinite(inch)) return null;
    return feetInchesToMetres(ft, inch, isNegative ? -1 : 1);
  }

  const inOnlyMatch = body.match(/^(\d+(?:\.\d+)?)\s*(?:"|in|inch|inches)$/i);
  if (inOnlyMatch) {
    const inch = Number(inOnlyMatch[1]);
    if (!Number.isFinite(inch)) return null;
    return (isNegative ? -1 : 1) * inch * METRES_PER_INCH;
  }

  const plain = Number(trimmed);
  if (Number.isFinite(plain)) {
    return plain * METRES_PER_FOOT;
  }

  return null;
}

export function getUnitStep(unit: DisplayUnit): number {
  switch (unit) {
    case 'm':
      return 0.05;
    case 'cm':
      return 5;
    case 'mm':
      return 10;
    case 'ft':
      return 0.25;
    case 'in':
      return 1;
    case 'ft-in':
      return 1;
  }
}

export function getUnitPrecision(unit: DisplayUnit): number {
  switch (unit) {
    case 'm':
      return 2;
    case 'cm':
      return 1;
    case 'mm':
      return 0;
    case 'ft':
      return 2;
    case 'in':
      return 1;
    case 'ft-in':
      return 1;
  }
}

export function formatLength(metres: number, unit: DisplayUnit): string {
  if (!Number.isFinite(metres)) return '—';
  if (unit === 'ft-in') {
    const { sign, feet, inches } = metresToFeetInches(metres);
    const prefix = sign < 0 ? '-' : '';
    const inchStr = Number.isInteger(inches) ? String(inches) : inches.toFixed(1);
    return `${prefix}${feet}' ${inchStr}"`;
  }
  const value = metresToUnitValue(metres, unit);
  return `${value.toFixed(getUnitPrecision(unit))} ${unit}`;
}

export function formatArea(squareMetres: number, unit: DisplayUnit): string {
  if (!Number.isFinite(squareMetres)) return '—';
  if (isImperialUnit(unit)) {
    const sqFt = squareMetres / (METRES_PER_FOOT * METRES_PER_FOOT);
    return `${sqFt.toFixed(1)} ft²`;
  }
  return `${squareMetres.toFixed(2)} m²`;
}

export function formatVolume(cubicMetres: number, unit: DisplayUnit): string {
  if (!Number.isFinite(cubicMetres)) return '—';
  if (isImperialUnit(unit)) {
    const gallons = cubicMetres * 264.172052;
    return `${Math.round(gallons).toLocaleString()} gal`;
  }
  return `${cubicMetres.toFixed(2)} m³`;
}

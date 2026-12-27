import { describe, expect, it } from 'vitest';
import {
  feetInchesToMetres,
  formatArea,
  formatLength,
  formatVolume,
  metresToFeetInches,
  metresToUnitValue,
  parseFeetInchesString,
  unitValueToMetres,
} from './units';

describe('Unit conversion & formatting helpers', () => {
  it('round-trips m, cm, mm, ft, and in conversions accurately', () => {
    const units = ['m', 'cm', 'mm', 'ft', 'in'] as const;
    for (const u of units) {
      const converted = metresToUnitValue(8.0, u);
      const back = unitValueToMetres(converted, u);
      expect(back).toBeCloseTo(8.0, 6);
    }
    expect(metresToUnitValue(0.2, 'mm')).toBeCloseTo(200, 4);
    expect(metresToUnitValue(1.5, 'cm')).toBeCloseTo(150, 4);
    expect(metresToUnitValue(0.3048, 'ft')).toBeCloseTo(1, 6);
    expect(metresToUnitValue(0.0254, 'in')).toBeCloseTo(1, 6);
  });

  it('converts and formats feet & inches combined with carry-over safety', () => {
    const fi = metresToFeetInches(8.0);
    expect(fi.sign).toBe(1);
    expect(fi.feet).toBe(26);
    expect(fi.inches).toBeCloseTo(2.96, 1);

    const back = feetInchesToMetres(fi.feet, fi.inches, fi.sign);
    expect(back).toBeCloseTo(8.0, 3);

    // 1.524 m = exactly 5 ft 0 in
    const exact = metresToFeetInches(1.524);
    expect(exact.feet).toBe(5);
    expect(exact.inches).toBe(0);

    expect(formatLength(1.524, 'ft-in')).toBe(`5' 0"`);
    expect(formatLength(0.2, 'mm')).toBe('200 mm');
    expect(formatLength(1.5, 'cm')).toBe('150.0 cm');
    expect(formatLength(8.0, 'm')).toBe('8.00 m');
  });

  it('parses human-entered feet & inches strings', () => {
    expect(parseFeetInchesString(`10' 6"`)).toBeCloseTo(3.2004, 3);
    expect(parseFeetInchesString(`10ft 6in`)).toBeCloseTo(3.2004, 3);
    expect(parseFeetInchesString(`12'`)).toBeCloseTo(3.6576, 3);
    expect(parseFeetInchesString(`24"`)).toBeCloseTo(0.6096, 3);
    expect(parseFeetInchesString('invalid')).toBeNull();
  });

  it('formats area and volume in metric and imperial units', () => {
    expect(formatArea(32, 'm')).toBe('32.00 m²');
    expect(formatArea(1, 'ft')).toMatch(/10\.8 ft²/);
    expect(formatVolume(41.04, 'm')).toBe('41.04 m³');
    expect(formatVolume(1, 'ft-in')).toBe('264 gal');
  });
});

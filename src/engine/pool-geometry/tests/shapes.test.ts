import { describe, expect, it } from 'vitest';
import {
  DEFAULT_POOL_CONFIGURATION,
  validatePoolConfiguration,
  type PoolConfiguration,
} from '../index';

describe('PoolShape validation', () => {
  it('rejects unknown shape identifiers', () => {
    const invalid = {
      ...DEFAULT_POOL_CONFIGURATION,
      shape: { type: 'kidney' },
    };
    const result = validatePoolConfiguration(invalid);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === 'INVALID_SHAPE')).toBe(true);
  });

  it('requires equal length and width for square and circle pools', () => {
    const badSquare: PoolConfiguration = {
      ...DEFAULT_POOL_CONFIGURATION,
      shape: { type: 'square' },
      dimensions: { length: 8, width: 4, wallThickness: 0.2, floorThickness: 0.2 },
    };
    expect(validatePoolConfiguration(badSquare).valid).toBe(false);

    const badCircle: PoolConfiguration = {
      ...DEFAULT_POOL_CONFIGURATION,
      shape: { type: 'circle' },
      dimensions: { length: 6, width: 5, wallThickness: 0.2, floorThickness: 0.2 },
    };
    expect(validatePoolConfiguration(badCircle).valid).toBe(false);
  });

  it('rejects oversized corner radius on rectangle and square pools', () => {
    const badRect: PoolConfiguration = {
      ...DEFAULT_POOL_CONFIGURATION,
      shape: { type: 'rectangle', cornerRadius: 2.5 },
      dimensions: { length: 8, width: 4, wallThickness: 0.2, floorThickness: 0.2 },
    };
    const result = validatePoolConfiguration(badRect);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.path === 'shape.cornerRadius')).toBe(true);
  });

  it('validates l-shape required fields and leg bounds', () => {
    const missingFields = {
      ...DEFAULT_POOL_CONFIGURATION,
      shape: { type: 'l-shape' },
    };
    expect(validatePoolConfiguration(missingFields).valid).toBe(false);

    const oversizedLeg: PoolConfiguration = {
      ...DEFAULT_POOL_CONFIGURATION,
      shape: {
        type: 'l-shape',
        legLength: 10,
        legWidth: 2,
        corner: 'back-left',
      },
      dimensions: { length: 8, width: 6, wallThickness: 0.2, floorThickness: 0.2 },
    };
    const legResult = validatePoolConfiguration(oversizedLeg);
    expect(legResult.valid).toBe(false);
    expect(legResult.errors.some((e) => e.path === 'shape.legLength')).toBe(true);
  });

  it('rejects freeform shapes with fewer than 3 unique control points', () => {
    const tooFew: PoolConfiguration = {
      ...DEFAULT_POOL_CONFIGURATION,
      shape: {
        type: 'freeform',
        controlPoints: [
          { x: 0, z: 0 },
          { x: 4, z: 0 },
        ],
      },
    };
    expect(validatePoolConfiguration(tooFew).valid).toBe(false);

    const duplicatePoints: PoolConfiguration = {
      ...DEFAULT_POOL_CONFIGURATION,
      shape: {
        type: 'freeform',
        controlPoints: [
          { x: 0, z: 0 },
          { x: 4, z: 0 },
          { x: 0, z: 0 },
        ],
      },
    };
    const dupResult = validatePoolConfiguration(duplicatePoints);
    expect(dupResult.valid).toBe(false);
    expect(dupResult.errors.some((e) => e.path === 'shape.controlPoints')).toBe(true);
  });

  it('rejects freeform tension outside [0, 1]', () => {
    const badTension: PoolConfiguration = {
      ...DEFAULT_POOL_CONFIGURATION,
      shape: {
        type: 'freeform',
        smooth: true,
        tension: 1.5,
        controlPoints: [
          { x: 0, z: 0 },
          { x: 4, z: 0 },
          { x: 2, z: 3 },
        ],
      },
    };
    expect(validatePoolConfiguration(badTension).valid).toBe(false);
  });
});

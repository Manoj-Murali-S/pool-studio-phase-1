import { describe, expect, it } from 'vitest';
import {
  DEFAULT_POOL_CONFIGURATION,
  PoolGeometryEngine,
  validatePoolConfiguration,
  type PoolConfiguration,
} from '../index';

function makeConfig(overrides: Partial<PoolConfiguration> = {}): PoolConfiguration {
  return {
    ...DEFAULT_POOL_CONFIGURATION,
    ...overrides,
    dimensions: {
      ...DEFAULT_POOL_CONFIGURATION.dimensions,
      ...(overrides.dimensions ?? {}),
    },
    depth: {
      ...DEFAULT_POOL_CONFIGURATION.depth,
      ...(overrides.depth ?? {}),
    },
  };
}

describe('PoolConfiguration validation', () => {
  it('accepts the default rectangular configuration', () => {
    const result = validatePoolConfiguration(DEFAULT_POOL_CONFIGURATION);
    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.data).toEqual(DEFAULT_POOL_CONFIGURATION);
  });

  it('accepts valid configurations for all six supported shapes', () => {
    const configs: PoolConfiguration[] = [
      makeConfig({
        id: 'rect-1',
        shape: { type: 'rectangle', cornerRadius: 0.3 },
      }),
      makeConfig({
        id: 'square-1',
        shape: { type: 'square', cornerRadius: 0.2 },
        dimensions: { length: 5, width: 5, wallThickness: 0.2, floorThickness: 0.2 },
      }),
      makeConfig({
        id: 'circle-1',
        shape: { type: 'circle' },
        dimensions: { length: 6, width: 6, wallThickness: 0.2, floorThickness: 0.2 },
      }),
      makeConfig({
        id: 'oval-1',
        shape: { type: 'oval' },
        dimensions: { length: 9, width: 4.5, wallThickness: 0.2, floorThickness: 0.2 },
      }),
      makeConfig({
        id: 'l-shape-1',
        shape: {
          type: 'l-shape',
          legLength: 3.5,
          legWidth: 2.0,
          corner: 'front-right',
          cornerRadius: 0.15,
        },
        dimensions: { length: 10, width: 6, wallThickness: 0.25, floorThickness: 0.25 },
      }),
      makeConfig({
        id: 'freeform-1',
        shape: {
          type: 'freeform',
          smooth: true,
          tension: 0.5,
          controlPoints: [
            { x: -4, z: -2 },
            { x: 0, z: -3 },
            { x: 4, z: -1.5 },
            { x: 3.5, z: 2.5 },
            { x: -3.5, z: 2 },
          ],
        },
      }),
    ];

    for (const cfg of configs) {
      const result = validatePoolConfiguration(cfg);
      expect(result.valid, `${cfg.id} should be valid`).toBe(true);
      expect(result.errors).toEqual([]);
    }
  });

  it('rejects non-positive and non-finite dimensions', () => {
    const invalidDims = [
      { length: 0, width: 4, wallThickness: 0.2, floorThickness: 0.2 },
      { length: -8, width: 4, wallThickness: 0.2, floorThickness: 0.2 },
      { length: 8, width: -1, wallThickness: 0.2, floorThickness: 0.2 },
      { length: Number.NaN, width: 4, wallThickness: 0.2, floorThickness: 0.2 },
      { length: Number.POSITIVE_INFINITY, width: 4, wallThickness: 0.2, floorThickness: 0.2 },
      { length: 8, width: 4, wallThickness: 0, floorThickness: 0.2 },
      { length: 8, width: 4, wallThickness: 0.2, floorThickness: -0.2 },
    ];

    for (const dimensions of invalidDims) {
      const result = validatePoolConfiguration(makeConfig({ dimensions }));
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === 'INVALID_DIMENSIONS')).toBe(true);
    }
  });

  it('rejects wall/floor thicknesses outside structural bounds', () => {
    const thinWall = validatePoolConfiguration(
      makeConfig({
        dimensions: { length: 8, width: 4, wallThickness: 0.01, floorThickness: 0.2 },
      }),
    );
    expect(thinWall.valid).toBe(false);
    expect(thinWall.errors.some((e) => e.path === 'dimensions.wallThickness')).toBe(true);

    const thickFloor = validatePoolConfiguration(
      makeConfig({
        dimensions: { length: 8, width: 4, wallThickness: 0.2, floorThickness: 3.5 },
      }),
    );
    expect(thickFloor.valid).toBe(false);
    expect(thickFloor.errors.some((e) => e.path === 'dimensions.floorThickness')).toBe(true);
  });

  it('rejects invalid depth configurations', () => {
    const deepLessThanShallow = validatePoolConfiguration(
      makeConfig({
        depth: {
          profile: 'sloped',
          shallowDepth: 2.0,
          deepDepth: 1.2,
        },
      }),
    );
    expect(deepLessThanShallow.valid).toBe(false);
    expect(deepLessThanShallow.errors.some((e) => e.code === 'INVALID_DEPTH')).toBe(true);

    const flatMismatch = validatePoolConfiguration(
      makeConfig({
        depth: {
          profile: 'flat',
          shallowDepth: 1.2,
          deepDepth: 1.8,
        },
      }),
    );
    expect(flatMismatch.valid).toBe(false);
    expect(flatMismatch.errors.some((e) => e.path === 'depth.deepDepth')).toBe(true);

    const badSlopeRatios = validatePoolConfiguration(
      makeConfig({
        depth: {
          profile: 'sloped',
          shallowDepth: 1.2,
          deepDepth: 1.8,
          slopeStartRatio: 0.8,
          slopeEndRatio: 0.2,
        },
      }),
    );
    expect(badSlopeRatios.valid).toBe(false);
    expect(badSlopeRatios.errors.some((e) => e.path === 'depth.slopeEndRatio')).toBe(true);
  });

  it('emits non-fatal warnings for unusually thin walls or extreme aspect ratios', () => {
    const result = validatePoolConfiguration(
      makeConfig({
        dimensions: { length: 25, width: 2, wallThickness: 0.08, floorThickness: 0.08 },
      }),
    );
    expect(result.valid).toBe(true);
    expect(result.warnings.map((w) => w.code)).toEqual(
      expect.arrayContaining(['THIN_WALL', 'THIN_FLOOR', 'EXTREME_ASPECT_RATIO']),
    );
  });

  it('exposes a typed PoolGeometryEngine facade', () => {
    const engine = new PoolGeometryEngine({ curveSegments: 48 });
    expect(engine.getDefaultOptions().curveSegments).toBe(48);

    const result = engine.generate(DEFAULT_POOL_CONFIGURATION);
    expect(result.ok).toBe(true);
    expect(result.stage).toBe('output-validated');
    expect(result.config).toEqual(DEFAULT_POOL_CONFIGURATION);
    expect(result.boundary).not.toBeNull();
    expect(result.meshes?.shell).not.toBeNull();
    expect(result.errors).toEqual([]);

    const invalidResult = engine.generate(
      makeConfig({
        dimensions: { length: -5, width: 4, wallThickness: 0.2, floorThickness: 0.2 },
      }),
    );
    expect(invalidResult.ok).toBe(false);
    expect(invalidResult.stage).toBe('failed');
    expect(invalidResult.config).toBeNull();
  });
});

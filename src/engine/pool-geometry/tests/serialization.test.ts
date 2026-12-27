import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_POOL_CONFIGURATION,
  POOL_CONFIG_SCHEMA_VERSION,
  POOL_UNITS,
  clonePoolConfiguration,
  deserializePoolConfiguration,
  isStrictlySerializable,
  serializePoolConfiguration,
  validatePoolConfiguration,
  type PoolConfiguration,
} from '../index';

describe('PoolConfiguration serialisation', () => {
  it('round-trips a configuration through JSON without loss', () => {
    const json = serializePoolConfiguration(DEFAULT_POOL_CONFIGURATION, true);
    const restored = deserializePoolConfiguration(json);
    expect(restored).toEqual(DEFAULT_POOL_CONFIGURATION);
    expect(isStrictlySerializable(restored)).toBe(true);
  });

  it('deep-clones configurations independently of the source object', () => {
    const cloned = clonePoolConfiguration(DEFAULT_POOL_CONFIGURATION);
    cloned.dimensions.length = 12;
    expect(DEFAULT_POOL_CONFIGURATION.dimensions.length).toBe(8);
  });

  it('rejects non-serialisable runtime objects in configuration metadata', () => {
    class FakeThreeObject {
      isObject3D = true;
    }

    expect(isStrictlySerializable(new FakeThreeObject())).toBe(false);
    expect(isStrictlySerializable(new Date())).toBe(false);
    expect(isStrictlySerializable(() => 42)).toBe(false);
    expect(isStrictlySerializable(Number.NaN)).toBe(false);

    const invalidWithRuntimeObject = {
      ...DEFAULT_POOL_CONFIGURATION,
      metadata: {
        mesh: new FakeThreeObject(),
      },
    };
    expect(validatePoolConfiguration(invalidWithRuntimeObject).valid).toBe(false);
  });

  it('rejects invalid JSON or schema-violating payloads during deserialisation', () => {
    expect(() => deserializePoolConfiguration('{bad json')).toThrow();
    expect(() =>
      deserializePoolConfiguration(JSON.stringify({ id: 'missing-fields' })),
    ).toThrow();
  });

  it('preserves arbitrary valid rectangular configurations under JSON round-trip (property test)', () => {
    const rectConfigArb = fc
      .record({
        length: fc.double({ min: 0.5, max: 50, noNaN: true, noDefaultInfinity: true }),
        width: fc.double({ min: 0.5, max: 50, noNaN: true, noDefaultInfinity: true }),
        wallThickness: fc.double({ min: 0.05, max: 1.5, noNaN: true, noDefaultInfinity: true }),
        floorThickness: fc.double({ min: 0.05, max: 1.5, noNaN: true, noDefaultInfinity: true }),
        shallowDepth: fc.double({ min: 0.2, max: 5, noNaN: true, noDefaultInfinity: true }),
        extraDepth: fc.double({ min: 0, max: 5, noNaN: true, noDefaultInfinity: true }),
      })
      .map(
        ({ length, width, wallThickness, floorThickness, shallowDepth, extraDepth }): PoolConfiguration => ({
          schemaVersion: POOL_CONFIG_SCHEMA_VERSION,
          id: 'prop-rect',
          units: POOL_UNITS,
          shape: { type: 'rectangle' },
          dimensions: { length, width, wallThickness, floorThickness },
          depth: {
            profile: 'sloped',
            shallowDepth,
            deepDepth: shallowDepth + extraDepth,
          },
        }),
      );

    fc.assert(
      fc.property(rectConfigArb, (cfg) => {
        const json = serializePoolConfiguration(cfg);
        const restored = deserializePoolConfiguration(json);
        expect(restored).toEqual(cfg);
      }),
      { numRuns: 100 },
    );
  });
});

import type { PoolConfiguration } from '../types';
import { poolConfigurationSchema } from '../schemas';

/**
 * Serialise a validated PoolConfiguration into a canonical JSON string.
 *
 * Throws if the input fails schema validation so non-serialisable runtime values
 * (functions, Three.js objects, NaN/Infinity) are rejected before persistence.
 */
export function serializePoolConfiguration(
  config: PoolConfiguration,
  pretty = false,
): string {
  const parsed = poolConfigurationSchema.parse(config);
  return JSON.stringify(parsed, null, pretty ? 2 : undefined);
}

/**
 * Parse and validate a JSON string back into a typed PoolConfiguration.
 */
export function deserializePoolConfiguration(rawJson: string): PoolConfiguration {
  const decoded: unknown = JSON.parse(rawJson);
  return poolConfigurationSchema.parse(decoded);
}

/**
 * Deep-clone a PoolConfiguration via JSON round-trip after validation.
 * Useful for snapshots, undo/redo stacks, and worker message passing.
 */
export function clonePoolConfiguration(config: PoolConfiguration): PoolConfiguration {
  return deserializePoolConfiguration(serializePoolConfiguration(config));
}

/**
 * Verify that an arbitrary value contains only JSON-safe primitives/arrays/plain objects
 * (no functions, symbols, undefined, bigint, NaN/Infinity, Map/Set, Date, or class instances).
 */
export function isStrictlySerializable(value: unknown, seen = new WeakSet<object>()): boolean {
  if (value === null) return true;

  const t = typeof value;
  if (t === 'string' || t === 'boolean') return true;
  if (t === 'number') return Number.isFinite(value);
  if (t === 'undefined' || t === 'function' || t === 'symbol' || t === 'bigint') {
    return false;
  }

  if (typeof value === 'object') {
    if (seen.has(value)) return false;
    seen.add(value);

    if (Array.isArray(value)) {
      return value.every((item) => isStrictlySerializable(item, seen));
    }

    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      return false;
    }

    for (const entry of Object.values(value as Record<string, unknown>)) {
      if (!isStrictlySerializable(entry, seen)) {
        return false;
      }
    }
    return true;
  }

  return false;
}

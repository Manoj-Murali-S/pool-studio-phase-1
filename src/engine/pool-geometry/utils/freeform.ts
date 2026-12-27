import type { FreeformControlPoint, Point2D } from '../types';
import { closeContour } from './polygon';

/** Generates a deterministic unique point ID not already present in `existingIds`. */
export function createFreeformPointId(existingIds: ReadonlySet<string>, prefix = 'pt'): string {
  let index = existingIds.size + 1;
  while (existingIds.has(`${prefix}-${index}`)) {
    index++;
  }
  return `${prefix}-${index}`;
}

/** Ensures every freeform control point has a unique non-empty string ID. */
export function ensureUniqueFreeformPointIds(
  points: readonly FreeformControlPoint[],
  prefix = 'pt',
): Array<FreeformControlPoint & { id: string }> {
  const seen = new Set<string>();
  return points.map((pt) => {
    const baseId = pt.id?.trim();
    if (baseId && !seen.has(baseId)) {
      seen.add(baseId);
      return { id: baseId, x: pt.x, z: pt.z };
    }
    const assigned = createFreeformPointId(seen, prefix);
    seen.add(assigned);
    return { id: assigned, x: pt.x, z: pt.z };
  });
}

/** Inserts a new control point immutably at `insertIndex` (or appends at the end). */
export function addFreeformPoint(
  points: readonly FreeformControlPoint[],
  point: FreeformControlPoint,
  insertIndex?: number,
): Array<FreeformControlPoint & { id: string }> {
  const withIds = ensureUniqueFreeformPointIds(points);
  const existingIds = new Set(withIds.map((p) => p.id));
  const newId =
    point.id && !existingIds.has(point.id)
      ? point.id
      : createFreeformPointId(existingIds);

  const nextPoint = { id: newId, x: point.x, z: point.z };
  if (insertIndex === undefined || insertIndex >= withIds.length) {
    return [...withIds, nextPoint];
  }
  const idx = Math.max(0, Math.floor(insertIndex));
  return [...withIds.slice(0, idx), nextPoint, ...withIds.slice(idx)];
}

/** Removes a control point by ID (or numeric index), enforcing at least 3 remaining points. */
export function removeFreeformPoint<T extends FreeformControlPoint>(
  points: readonly T[],
  idOrIndex: string | number,
): T[] {
  const idx =
    typeof idOrIndex === 'number'
      ? idOrIndex
      : points.findIndex((p) => p.id === idOrIndex);

  if (idx < 0 || idx >= points.length) {
    throw new Error(`Freeform point "${idOrIndex}" was not found.`);
  }
  if (points.length <= 3) {
    throw new Error('Cannot remove point: a freeform polygon requires at least 3 points.');
  }

  return [...points.slice(0, idx), ...points.slice(idx + 1)];
}

/** Repositions a control point by ID (or numeric index) to new X/Z coordinates. */
export function moveFreeformPoint<T extends FreeformControlPoint>(
  points: readonly T[],
  idOrIndex: string | number,
  nextPosition: Point2D,
): T[] {
  if (!Number.isFinite(nextPosition.x) || !Number.isFinite(nextPosition.z)) {
    throw new Error('Freeform point coordinates must be finite numbers.');
  }

  const idx =
    typeof idOrIndex === 'number'
      ? idOrIndex
      : points.findIndex((p) => p.id === idOrIndex);

  if (idx < 0 || idx >= points.length) {
    throw new Error(`Freeform point "${idOrIndex}" was not found.`);
  }

  return points.map((p, i) =>
    i === idx ? { ...p, x: nextPosition.x, z: nextPosition.z } : { ...p },
  );
}

/** Reorders a control point immutably from `fromIndex` to `toIndex`. */
export function reorderFreeformPoints<T extends FreeformControlPoint>(
  points: readonly T[],
  fromIndex: number,
  toIndex: number,
): T[] {
  if (
    fromIndex < 0 ||
    fromIndex >= points.length ||
    toIndex < 0 ||
    toIndex >= points.length
  ) {
    throw new Error(`Invalid reorder indices (${fromIndex} -> ${toIndex}).`);
  }

  const next = points.map((p) => ({ ...p }));
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

/** Returns a closed copy of the freeform perimeter (last vertex matches first). */
export function closeFreeformPerimeter(
  points: readonly FreeformControlPoint[],
): Point2D[] {
  return closeContour(points.map((p) => ({ x: p.x, z: p.z })));
}

import type {
  GeometryOptions,
  LShapePoolShape,
  Point2D,
  PoolConfiguration,
} from '../types';
import { centerContourAtOrigin, normalizeContour } from '../utils';
import { resolveFreeformSampler } from './freeformSampler';
import type { ShapeBoundaryGenerator } from './interfaces';

function sampleArc(
  cx: number,
  cz: number,
  radius: number,
  startAngle: number,
  endAngle: number,
  segments: number,
): Point2D[] {
  const pts: Point2D[] = [];
  const count = Math.max(2, segments);
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const angle = startAngle + (endAngle - startAngle) * t;
    pts.push({
      x: cx + Math.cos(angle) * radius,
      z: cz + Math.sin(angle) * radius,
    });
  }
  return pts;
}

function generateRoundedRect(
  length: number,
  width: number,
  cornerRadius: number | undefined,
  curveSegments: number,
): Point2D[] {
  const hx = length / 2;
  const hz = width / 2;
  const maxRadius = Math.min(hx, hz);
  const r = Math.max(0, Math.min(cornerRadius ?? 0, maxRadius));

  if (r <= 1e-6) {
    // Exact 4-corner +Y CCW rectangle: back-left -> front-left -> front-right -> back-right
    return [
      { x: -hx, z: -hz },
      { x: -hx, z: hz },
      { x: hx, z: hz },
      { x: hx, z: -hz },
    ];
  }

  const cornerSegs = Math.max(4, Math.round(curveSegments / 4));
  return [
    ...sampleArc(-hx + r, -hz + r, r, -Math.PI / 2, -Math.PI, cornerSegs),
    ...sampleArc(-hx + r, hz - r, r, Math.PI, Math.PI / 2, cornerSegs),
    ...sampleArc(hx - r, hz - r, r, Math.PI / 2, 0, cornerSegs),
    ...sampleArc(hx - r, -hz + r, r, 0, -Math.PI / 2, cornerSegs),
  ];
}

function generateEllipse(
  radiusX: number,
  radiusZ: number,
  curveSegments: number,
  orientationDeg = 0,
): Point2D[] {
  const count = Math.max(8, Math.round(curveSegments));
  const rotRad = (orientationDeg * Math.PI) / 180;
  const cosR = Math.cos(rotRad);
  const sinR = Math.sin(rotRad);
  const pts: Point2D[] = [];

  // Step angle negatively so points walk +Y CCW in XZ plane.
  for (let i = 0; i < count; i++) {
    const angle = (-2 * Math.PI * i) / count;
    const lx = Math.cos(angle) * radiusX;
    const lz = Math.sin(angle) * radiusZ;
    pts.push({
      x: lx * cosR - lz * sinR,
      z: lx * sinR + lz * cosR,
    });
  }
  return pts;
}

function generateLShape(
  length: number,
  width: number,
  shape: LShapePoolShape,
): Point2D[] {
  const hx = length / 2;
  const hz = width / 2;

  // Allow explicit retained arm widths to override notch dimensions when supplied.
  const notchLength =
    shape.verticalArmWidth !== undefined
      ? length - shape.verticalArmWidth
      : shape.legLength;
  const notchWidth =
    shape.horizontalArmWidth !== undefined
      ? width - shape.horizontalArmWidth
      : shape.legWidth;

  switch (shape.corner) {
    case 'front-right': {
      // Notch removed from (+x, +z)
      const nx = hx - notchLength;
      const nz = hz - notchWidth;
      return [
        { x: -hx, z: -hz },
        { x: -hx, z: hz },
        { x: nx, z: hz },
        { x: nx, z: nz },
        { x: hx, z: nz },
        { x: hx, z: -hz },
      ];
    }
    case 'front-left': {
      // Notch removed from (-x, +z)
      const nx = -hx + notchLength;
      const nz = hz - notchWidth;
      return [
        { x: -hx, z: -hz },
        { x: -hx, z: nz },
        { x: nx, z: nz },
        { x: nx, z: hz },
        { x: hx, z: hz },
        { x: hx, z: -hz },
      ];
    }
    case 'back-right': {
      // Notch removed from (+x, -z)
      const nx = hx - notchLength;
      const nz = -hz + notchWidth;
      return [
        { x: -hx, z: -hz },
        { x: -hx, z: hz },
        { x: hx, z: hz },
        { x: hx, z: nz },
        { x: nx, z: nz },
        { x: nx, z: -hz },
      ];
    }
    case 'back-left':
    default: {
      // Notch removed from (-x, -z)
      const nx = -hx + notchLength;
      const nz = -hz + notchWidth;
      return [
        { x: nx, z: -hz },
        { x: nx, z: nz },
        { x: -hx, z: nz },
        { x: -hx, z: hz },
        { x: hx, z: hz },
        { x: hx, z: -hz },
      ];
    }
  }
}

/**
 * Generates closed, normalised (+Y CCW) outer pool boundary contours in the XZ plane.
 *
 * Supports all six canonical pool shapes through a single boundary contract:
 * rectangle, square, circle, oval, l-shape, and freeform polygon (with a pluggable
 * FreeformContourSampler for future Bézier/spline modes).
 */
export class DefaultShapeBoundaryGenerator implements ShapeBoundaryGenerator {
  generateOuterContour(
    config: PoolConfiguration,
    options: GeometryOptions,
  ): Point2D[] {
    const { shape, dimensions } = config;
    let raw: Point2D[];

    switch (shape.type) {
      case 'rectangle':
        raw = generateRoundedRect(
          dimensions.length,
          dimensions.width,
          shape.cornerRadius,
          options.curveSegments,
        );
        break;

      case 'square':
        raw = generateRoundedRect(
          dimensions.length,
          dimensions.length,
          shape.cornerRadius,
          options.curveSegments,
        );
        break;

      case 'circle': {
        const radius = shape.radius ?? dimensions.length / 2;
        const segments = shape.segments ?? options.curveSegments;
        raw = generateEllipse(radius, radius, segments, shape.orientationDeg ?? 0);
        break;
      }

      case 'oval': {
        const radiusX = shape.majorRadius ?? dimensions.length / 2;
        const radiusZ = shape.minorRadius ?? dimensions.width / 2;
        const segments = shape.segments ?? options.curveSegments;
        raw = generateEllipse(radiusX, radiusZ, segments, shape.orientationDeg ?? 0);
        break;
      }

      case 'l-shape':
        raw = generateLShape(dimensions.length, dimensions.width, shape);
        break;

      case 'freeform': {
        const sampler = resolveFreeformSampler(shape.curveType ?? 'polygon');
        raw = sampler.sample(shape.controlPoints, options, shape.tension);
        break;
      }
    }

    const normalized = normalizeContour(raw, options.tolerance);
    if (normalized.length < 3) {
      throw new Error(
        `Shape "${shape.type}" generated fewer than 3 unique boundary vertices.`,
      );
    }

    return options.centerAtOrigin ? centerContourAtOrigin(normalized) : normalized;
  }
}

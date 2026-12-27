import { z } from 'zod';
import {
  L_SHAPE_CORNERS,
  POOL_CONFIG_SCHEMA_VERSION,
  POOL_DEPTH_PROFILES,
  POOL_SHAPE_IDS,
  POOL_SLOPE_DIRECTIONS,
  POOL_UNITS,
  type JsonValue,
  type PoolConfiguration,
  type PoolDimensions,
  type PoolDepth,
  type PoolShape,
  type GeometryOptions,
  type Point2D,
} from '../types';

/** Engineering guardrails for canonical metre-scale pool validation. */
export const POOL_LIMITS = {
  minDimension: 0.5,
  maxDimension: 200,
  minWallThickness: 0.05,
  maxWallThickness: 2.0,
  minFloorThickness: 0.05,
  maxFloorThickness: 2.0,
  minDepth: 0.2,
  maxDepth: 15.0,
  minFreeformPoints: 3,
  maxFreeformPoints: 512,
  minCurveSegments: 8,
  maxCurveSegments: 512,
} as const;

const finiteNumber = (label: string) =>
  z.number({ error: `${label} must be a number` }).finite({
    error: `${label} must be a finite number`,
  });

const positiveFiniteNumber = (label: string) =>
  finiteNumber(label).gt(0, { error: `${label} must be greater than 0` });

/** Recursive JSON value validator ensuring strict serialisability. */
export const jsonValueSchema: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([
    z.string(),
    z.number().finite({ error: 'Metadata numbers must be finite' }),
    z.boolean(),
    z.null(),
    z.array(jsonValueSchema),
    z.record(z.string(), jsonValueSchema),
  ]),
);

/** 2D point in the XZ plan plane (metres). */
export const point2DSchema: z.ZodType<Point2D> = z.object({
  x: finiteNumber('Point x coordinate'),
  z: finiteNumber('Point z coordinate'),
});

/** Pool shape identifier enum schema. */
export const poolShapeIdSchema = z.enum(POOL_SHAPE_IDS);

export const rectanglePoolShapeSchema = z.object({
  type: z.literal('rectangle'),
  cornerRadius: finiteNumber('cornerRadius')
    .min(0, { error: 'cornerRadius must be 0 or greater' })
    .optional(),
});

export const squarePoolShapeSchema = z.object({
  type: z.literal('square'),
  cornerRadius: finiteNumber('cornerRadius')
    .min(0, { error: 'cornerRadius must be 0 or greater' })
    .optional(),
});

export const circlePoolShapeSchema = z.object({
  type: z.literal('circle'),
  radius: positiveFiniteNumber('radius').max(POOL_LIMITS.maxDimension / 2, {
    error: `radius must be <= ${POOL_LIMITS.maxDimension / 2} m`,
  }).optional(),
  segments: z
    .number()
    .int()
    .min(POOL_LIMITS.minCurveSegments)
    .max(POOL_LIMITS.maxCurveSegments)
    .optional(),
  orientationDeg: finiteNumber('orientationDeg').optional(),
});

export const ovalPoolShapeSchema = z.object({
  type: z.literal('oval'),
  majorRadius: positiveFiniteNumber('majorRadius').max(POOL_LIMITS.maxDimension / 2, {
    error: `majorRadius must be <= ${POOL_LIMITS.maxDimension / 2} m`,
  }).optional(),
  minorRadius: positiveFiniteNumber('minorRadius').max(POOL_LIMITS.maxDimension / 2, {
    error: `minorRadius must be <= ${POOL_LIMITS.maxDimension / 2} m`,
  }).optional(),
  segments: z
    .number()
    .int()
    .min(POOL_LIMITS.minCurveSegments)
    .max(POOL_LIMITS.maxCurveSegments)
    .optional(),
  orientationDeg: finiteNumber('orientationDeg').optional(),
});

export const lShapePoolShapeSchema = z.object({
  type: z.literal('l-shape'),
  legLength: positiveFiniteNumber('legLength'),
  legWidth: positiveFiniteNumber('legWidth'),
  horizontalArmWidth: positiveFiniteNumber('horizontalArmWidth').optional(),
  verticalArmWidth: positiveFiniteNumber('verticalArmWidth').optional(),
  corner: z.enum(L_SHAPE_CORNERS),
  cornerRadius: finiteNumber('cornerRadius')
    .min(0, { error: 'cornerRadius must be 0 or greater' })
    .optional(),
});

export const freeformControlPointSchema = z.object({
  id: z.string().trim().min(1, { error: 'Point id must be a non-empty string' }).optional(),
  x: finiteNumber('Point x coordinate'),
  z: finiteNumber('Point z coordinate'),
});

export const freeformPoolShapeSchema = z
  .object({
    type: z.literal('freeform'),
    controlPoints: z
      .array(freeformControlPointSchema)
      .min(POOL_LIMITS.minFreeformPoints, {
        error: `freeform shape requires at least ${POOL_LIMITS.minFreeformPoints} controlPoints`,
      })
      .max(POOL_LIMITS.maxFreeformPoints, {
        error: `freeform shape supports at most ${POOL_LIMITS.maxFreeformPoints} controlPoints`,
      }),
    curveType: z.enum(['polygon', 'catmull-rom', 'cubic-bezier']).optional(),
    smooth: z.boolean().optional(),
    tension: finiteNumber('tension')
      .min(0, { error: 'tension must be between 0 and 1' })
      .max(1, { error: 'tension must be between 0 and 1' })
      .optional(),
  })
  .superRefine((shape, ctx) => {
    // Require at least 3 distinct points so the boundary cannot collapse to a point or line.
    const unique = new Set(shape.controlPoints.map((p) => `${p.x}:${p.z}`));
    if (unique.size < 3) {
      ctx.addIssue({
        code: 'custom',
        path: ['controlPoints'],
        message: 'freeform shape requires at least 3 distinct controlPoints',
      });
    }

    // Reject duplicate explicit point IDs.
    const seenIds = new Set<string>();
    for (let i = 0; i < shape.controlPoints.length; i++) {
      const id = shape.controlPoints[i].id;
      if (id !== undefined) {
        if (seenIds.has(id)) {
          ctx.addIssue({
            code: 'custom',
            path: ['controlPoints', i, 'id'],
            message: `Duplicate freeform control point id "${id}"`,
          });
        }
        seenIds.add(id);
      }
    }
  });

/** Discriminated union schema for all supported pool shapes. */
export const poolShapeSchema: z.ZodType<PoolShape> = z.discriminatedUnion('type', [
  rectanglePoolShapeSchema,
  squarePoolShapeSchema,
  circlePoolShapeSchema,
  ovalPoolShapeSchema,
  lShapePoolShapeSchema,
  freeformPoolShapeSchema,
]);

/** Canonical pool dimensions schema (metres). */
export const poolDimensionsSchema: z.ZodType<PoolDimensions> = z.object({
  length: positiveFiniteNumber('length').max(POOL_LIMITS.maxDimension, {
    error: `length must be <= ${POOL_LIMITS.maxDimension} m`,
  }),
  width: positiveFiniteNumber('width').max(POOL_LIMITS.maxDimension, {
    error: `width must be <= ${POOL_LIMITS.maxDimension} m`,
  }),
  wallThickness: positiveFiniteNumber('wallThickness')
    .min(POOL_LIMITS.minWallThickness, {
      error: `wallThickness must be >= ${POOL_LIMITS.minWallThickness} m`,
    })
    .max(POOL_LIMITS.maxWallThickness, {
      error: `wallThickness must be <= ${POOL_LIMITS.maxWallThickness} m`,
    }),
  floorThickness: positiveFiniteNumber('floorThickness')
    .min(POOL_LIMITS.minFloorThickness, {
      error: `floorThickness must be >= ${POOL_LIMITS.minFloorThickness} m`,
    })
    .max(POOL_LIMITS.maxFloorThickness, {
      error: `floorThickness must be <= ${POOL_LIMITS.maxFloorThickness} m`,
    }),
});

/** Vertical depth specification schema (metres). */
export const poolDepthSchema: z.ZodType<PoolDepth> = z
  .object({
    profile: z.enum(POOL_DEPTH_PROFILES),
    shallowDepth: positiveFiniteNumber('shallowDepth')
      .min(POOL_LIMITS.minDepth, {
        error: `shallowDepth must be >= ${POOL_LIMITS.minDepth} m`,
      })
      .max(POOL_LIMITS.maxDepth, {
        error: `shallowDepth must be <= ${POOL_LIMITS.maxDepth} m`,
      }),
    deepDepth: positiveFiniteNumber('deepDepth')
      .min(POOL_LIMITS.minDepth, {
        error: `deepDepth must be >= ${POOL_LIMITS.minDepth} m`,
      })
      .max(POOL_LIMITS.maxDepth, {
        error: `deepDepth must be <= ${POOL_LIMITS.maxDepth} m`,
      }),
    slopeDirection: z.enum(POOL_SLOPE_DIRECTIONS).optional(),
    slopeStartRatio: finiteNumber('slopeStartRatio')
      .min(0, { error: 'slopeStartRatio must be between 0 and 1' })
      .max(1, { error: 'slopeStartRatio must be between 0 and 1' })
      .optional(),
    slopeEndRatio: finiteNumber('slopeEndRatio')
      .min(0, { error: 'slopeEndRatio must be between 0 and 1' })
      .max(1, { error: 'slopeEndRatio must be between 0 and 1' })
      .optional(),
    deckElevation: finiteNumber('deckElevation').optional(),
    waterlineElevation: finiteNumber('waterlineElevation').optional(),
  })
  .superRefine((depth, ctx) => {
    if (depth.deepDepth < depth.shallowDepth) {
      ctx.addIssue({
        code: 'custom',
        path: ['deepDepth'],
        message: 'deepDepth must be greater than or equal to shallowDepth',
      });
    }

    if (depth.profile === 'flat' && depth.deepDepth !== depth.shallowDepth) {
      ctx.addIssue({
        code: 'custom',
        path: ['deepDepth'],
        message: 'flat depth profile requires shallowDepth and deepDepth to match',
      });
    }

    if (
      depth.slopeStartRatio !== undefined &&
      depth.slopeEndRatio !== undefined &&
      depth.slopeEndRatio < depth.slopeStartRatio
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['slopeEndRatio'],
        message: 'slopeEndRatio must be greater than or equal to slopeStartRatio',
      });
    }

    if (
      depth.waterlineElevation !== undefined &&
      depth.deckElevation !== undefined &&
      depth.waterlineElevation > depth.deckElevation + 1e-6
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['waterlineElevation'],
        message: 'waterlineElevation cannot exceed deckElevation',
      });
    }
  });

/** Complete serialisable PoolConfiguration schema with cross-field invariants. */
export const poolConfigurationSchema: z.ZodType<PoolConfiguration> = z
  .object({
    schemaVersion: z
      .number()
      .int()
      .positive()
      .default(POOL_CONFIG_SCHEMA_VERSION),
    id: z.string().trim().min(1, { error: 'id must be a non-empty string' }),
    name: z.string().trim().min(1).optional(),
    units: z.literal(POOL_UNITS),
    shape: poolShapeSchema,
    dimensions: poolDimensionsSchema,
    depth: poolDepthSchema,
    metadata: z.record(z.string(), jsonValueSchema).optional(),
  })
  .superRefine((config, ctx) => {
    const { shape, dimensions } = config;
    const minSpan = Math.min(dimensions.length, dimensions.width);

    if (minSpan < POOL_LIMITS.minDimension) {
      ctx.addIssue({
        code: 'custom',
        path: ['dimensions'],
        message: `length and width must both be >= ${POOL_LIMITS.minDimension} m`,
      });
    }

    switch (shape.type) {
      case 'square': {
        if (Math.abs(dimensions.length - dimensions.width) > 1e-6) {
          ctx.addIssue({
            code: 'custom',
            path: ['dimensions', 'width'],
            message: 'square shape requires dimensions.length to equal dimensions.width',
          });
        }
        if (shape.cornerRadius !== undefined && shape.cornerRadius > minSpan / 2) {
          ctx.addIssue({
            code: 'custom',
            path: ['shape', 'cornerRadius'],
            message: 'cornerRadius cannot exceed half of the smallest pool dimension',
          });
        }
        break;
      }

      case 'rectangle': {
        if (shape.cornerRadius !== undefined && shape.cornerRadius > minSpan / 2) {
          ctx.addIssue({
            code: 'custom',
            path: ['shape', 'cornerRadius'],
            message: 'cornerRadius cannot exceed half of the smallest pool dimension',
          });
        }
        break;
      }

      case 'circle': {
        if (Math.abs(dimensions.length - dimensions.width) > 1e-6) {
          ctx.addIssue({
            code: 'custom',
            path: ['dimensions', 'width'],
            message: 'circle shape requires dimensions.length (diameter X) to equal dimensions.width (diameter Z)',
          });
        }
        break;
      }

      case 'l-shape': {
        if (shape.legLength >= dimensions.length) {
          ctx.addIssue({
            code: 'custom',
            path: ['shape', 'legLength'],
            message: 'l-shape legLength must be strictly less than dimensions.length',
          });
        }
        if (shape.legWidth >= dimensions.width) {
          ctx.addIssue({
            code: 'custom',
            path: ['shape', 'legWidth'],
            message: 'l-shape legWidth must be strictly less than dimensions.width',
          });
        }
        if (shape.horizontalArmWidth !== undefined) {
          if (shape.horizontalArmWidth >= dimensions.width) {
            ctx.addIssue({
              code: 'custom',
              path: ['shape', 'horizontalArmWidth'],
              message: 'l-shape horizontalArmWidth must be strictly less than dimensions.width',
            });
          } else if (
            Math.abs(shape.horizontalArmWidth + shape.legWidth - dimensions.width) > 1e-4
          ) {
            ctx.addIssue({
              code: 'custom',
              path: ['shape', 'horizontalArmWidth'],
              message: 'l-shape horizontalArmWidth + legWidth must equal dimensions.width',
            });
          }
        }
        if (shape.verticalArmWidth !== undefined) {
          if (shape.verticalArmWidth >= dimensions.length) {
            ctx.addIssue({
              code: 'custom',
              path: ['shape', 'verticalArmWidth'],
              message: 'l-shape verticalArmWidth must be strictly less than dimensions.length',
            });
          } else if (
            Math.abs(shape.verticalArmWidth + shape.legLength - dimensions.length) > 1e-4
          ) {
            ctx.addIssue({
              code: 'custom',
              path: ['shape', 'verticalArmWidth'],
              message: 'l-shape verticalArmWidth + legLength must equal dimensions.length',
            });
          }
        }
        if (shape.cornerRadius !== undefined) {
          const maxFillet = Math.min(shape.legLength, shape.legWidth) / 2;
          if (shape.cornerRadius > maxFillet) {
            ctx.addIssue({
              code: 'custom',
              path: ['shape', 'cornerRadius'],
              message: 'l-shape cornerRadius cannot exceed half of the smallest leg dimension',
            });
          }
        }
        break;
      }

      case 'oval':
      case 'freeform':
        break;
    }
  });

/** Geometry engine runtime options schema. */
export const geometryOptionsSchema: z.ZodType<GeometryOptions> = z.object({
  curveSegments: z
    .number()
    .int()
    .min(POOL_LIMITS.minCurveSegments)
    .max(POOL_LIMITS.maxCurveSegments),
  tolerance: positiveFiniteNumber('tolerance').max(0.1),
  clipperScale: z.number().int().min(100).max(1_000_000),
  generateUVs: z.boolean(),
  generateNormals: z.boolean(),
  centerAtOrigin: z.boolean(),
  validateOutput: z.boolean(),
  strictValidation: z.boolean(),
});

export type PoolConfigurationInput = z.input<typeof poolConfigurationSchema>;
export type GeometryOptionsInput = z.input<typeof geometryOptionsSchema>;

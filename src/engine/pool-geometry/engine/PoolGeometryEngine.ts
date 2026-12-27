import {
  toCanonicalErrorCode,
  type GeometryError,
  type GeometryOptions,
  type GeometryPipelineStage,
  type GeometryWarning,
  type PoolBoundary,
  type PoolConfiguration,
  type PoolGeometryMetrics,
  type PoolGeometryResult,
  type PoolMeshSet,
} from '../types';
import {
  DefaultFloorGeometryGenerator,
  DefaultShapeBoundaryGenerator,
  DefaultWallGeometryGenerator,
  type FloorGeometryGenerator,
  type ShapeBoundaryGenerator,
  type WallGeometryGenerator,
} from '../generators';
import {
  ClipperPolygonOffsetProcessor,
  type PolygonOffsetProcessor,
} from '../processors';
import {
  computeBounds2D,
  computeBounds3D,
  computeOuterBottomY,
  mergeMeshBuffers,
  polygonArea,
  polygonPerimeter,
  resolveDeckElevation,
  resolveGeometryOptions,
  resolveGeometryTolerances,
  resolveWaterlineElevation,
} from '../utils';
import {
  DefaultGeometryValidator,
  validateOffsetResult,
  validatePolygon,
  validatePoolConfiguration,
  type ConfigurationValidationResult,
  type GeometryValidator,
} from '../validators';

class BoundaryValidationError extends Error {
  constructor(readonly errors: GeometryError[]) {
    super(errors.map((e) => e.message).join('; '));
    this.name = 'BoundaryValidationError';
  }
}

/** Injectable pipeline collaborators for PoolGeometryEngine. */
export interface PoolGeometryEngineDependencies {
  shapeGenerator?: ShapeBoundaryGenerator;
  offsetProcessor?: PolygonOffsetProcessor;
  floorGenerator?: FloorGeometryGenerator;
  wallGenerator?: WallGeometryGenerator;
  geometryValidator?: GeometryValidator;
}

/**
 * Primary facade for the Pool Studio deterministic geometry pipeline.
 *
 * Pipeline stages:
 * 1. Validate configuration (Zod schemas + engineering warnings).
 * 2. Generate outer 2D shape boundary contour (XZ plane, +Y CCW).
 * 3. Offset outer contour inward by `wallThickness` using Clipper2 (`clipper2-ts`).
 * 4. Generate internal floor (`earcut`) and external floor underside.
 * 5. Generate perimeter walls (outer outward + inner inward) and wall top coping cap.
 * 6. Merge structural shell, validate boundary/meshes, and compute metrics.
 */
export class PoolGeometryEngine {
  private readonly defaultOptions: GeometryOptions;
  private readonly shapeGenerator: ShapeBoundaryGenerator;
  private readonly offsetProcessor: PolygonOffsetProcessor;
  private readonly floorGenerator: FloorGeometryGenerator;
  private readonly wallGenerator: WallGeometryGenerator;
  private readonly geometryValidator: GeometryValidator;
  private lastBoundaryKey: string | null = null;
  private lastBoundary: PoolBoundary | null = null;
  private lastBoundaryValidated = false;
  private boundaryCacheHits = 0;
  private boundaryCacheMisses = 0;

  constructor(
    defaultOptions?: Partial<GeometryOptions>,
    dependencies?: PoolGeometryEngineDependencies,
  ) {
    this.defaultOptions = resolveGeometryOptions(defaultOptions);
    this.shapeGenerator =
      dependencies?.shapeGenerator ?? new DefaultShapeBoundaryGenerator();
    this.offsetProcessor =
      dependencies?.offsetProcessor ?? new ClipperPolygonOffsetProcessor();
    this.floorGenerator =
      dependencies?.floorGenerator ?? new DefaultFloorGeometryGenerator();
    this.wallGenerator =
      dependencies?.wallGenerator ?? new DefaultWallGeometryGenerator();
    this.geometryValidator =
      dependencies?.geometryValidator ?? new DefaultGeometryValidator();
  }

  /** Returns a copy of the engine's effective default options. */
  getDefaultOptions(): GeometryOptions {
    return { ...this.defaultOptions };
  }

  /** Returns selective boundary cache statistics (used for diagnostics & tests). */
  getCacheStats(): { hits: number; misses: number } {
    return { hits: this.boundaryCacheHits, misses: this.boundaryCacheMisses };
  }

  /** Clears the cached 2D outer/inner boundary. */
  clearCache(): void {
    this.lastBoundaryKey = null;
    this.lastBoundary = null;
    this.lastBoundaryValidated = false;
    this.boundaryCacheHits = 0;
    this.boundaryCacheMisses = 0;
  }

  /** Validates an arbitrary PoolConfiguration payload. */
  validateConfig(input: unknown): ConfigurationValidationResult {
    return validatePoolConfiguration(input);
  }

  /**
   * Executes the full geometry pipeline for a pool configuration and returns
   * a structured, serialisable `PoolGeometryResult`.
   */
  generate(
    input: PoolConfiguration,
    optionOverrides?: Partial<GeometryOptions>,
  ): PoolGeometryResult {
    const options = resolveGeometryOptions({
      ...this.defaultOptions,
      ...optionOverrides,
    });
    const timingsMs: Partial<Record<GeometryPipelineStage, number>> = {};
    const errors: GeometryError[] = [];
    const warnings: GeometryWarning[] = [];

    // Stage 1: Validate configuration
    const tValidate0 = performance.now();
    const validation = this.validateConfig(input);
    timingsMs.validated = performance.now() - tValidate0;
    warnings.push(...validation.warnings);

    if (!validation.valid || !validation.data) {
      return {
        ok: false,
        stage: 'failed',
        config: null,
        options,
        boundary: null,
        meshes: null,
        metrics: null,
        errors: validation.errors,
        warnings,
        timingsMs,
      };
    }

    const config = validation.data;

    // Stage 2 & 3: Outer boundary generation + inward polygon offsetting (cached across depth-only edits)
    let boundary: PoolBoundary;
    let boundaryFromCache = false;
    const tBoundary0 = performance.now();
    try {
      const resolved = this.getOrBuildBoundary(config, options);
      boundary = resolved.boundary;
      boundaryFromCache = resolved.fromCache;
      timingsMs['offset-computed'] = performance.now() - tBoundary0;
    } catch (err) {
      if (err instanceof BoundaryValidationError) {
        errors.push(...err.errors);
      } else {
        const message = err instanceof Error ? err.message : String(err);
        const isCollapse = /collapse|degenerate|exceed|disconnected/i.test(message);
        const code = isCollapse ? 'OFFSET_COLLAPSE' : 'INVALID_BOUNDARY';
        errors.push({
          code,
          canonicalCode: toCanonicalErrorCode(code),
          severity: 'error',
          message,
        });
      }
      return {
        ok: false,
        stage: 'failed',
        config,
        options,
        boundary: null,
        meshes: null,
        metrics: null,
        errors,
        warnings,
        timingsMs,
      };
    }

    if (options.validateOutput && (!boundaryFromCache || !this.lastBoundaryValidated)) {
      const bReport = this.geometryValidator.validateBoundary(boundary, options);
      warnings.push(...bReport.warnings);
      if (!bReport.valid) {
        this.lastBoundaryValidated = false;
        errors.push(...bReport.errors);
        return {
          ok: false,
          stage: 'failed',
          config,
          options,
          boundary,
          meshes: null,
          metrics: null,
          errors,
          warnings,
          timingsMs,
        };
      }
      this.lastBoundaryValidated = true;
    }

    // Stage 4 & 5: Floor, underside, walls, coping cap, and combined shell
    let meshes: PoolMeshSet;
    const tMesh0 = performance.now();
    try {
      meshes = this.generateShellMeshes(config, boundary, options);
      timingsMs['walls-generated'] = performance.now() - tMesh0;
    } catch (err) {
      errors.push({
        code: 'INVALID_TRIANGULATION',
        canonicalCode: 'INVALID_TRIANGULATION',
        severity: 'error',
        message: err instanceof Error ? err.message : String(err),
      });
      return {
        ok: false,
        stage: 'failed',
        config,
        options,
        boundary,
        meshes: null,
        metrics: null,
        errors,
        warnings,
        timingsMs,
      };
    }

    // Stage 6: Output & structural consistency validation
    const tOutputVal0 = performance.now();
    if (options.validateOutput) {
      const mReport = this.geometryValidator.validateMeshes(meshes, options);
      warnings.push(...mReport.warnings);
      errors.push(...mReport.errors);

      if (mReport.valid && this.geometryValidator.validateStructuralConsistency) {
        const sReport = this.geometryValidator.validateStructuralConsistency(
          config,
          boundary,
          meshes,
          options,
        );
        warnings.push(...sReport.warnings);
        errors.push(...sReport.errors);
      }
    }
    timingsMs['output-validated'] = performance.now() - tOutputVal0;

    if (options.strictValidation && warnings.length > 0 && errors.length === 0) {
      errors.push(
        ...warnings.map((w) => ({
          code: 'DEGENERATE_MESH' as const,
          canonicalCode: 'DEGENERATE_MESH' as const,
          severity: 'error' as const,
          message: `[strict] ${w.message}`,
          path: w.path,
        })),
      );
    }

    const waterlineY = resolveWaterlineElevation(config.depth);
    const deckY = resolveDeckElevation(config.depth);
    const outerBottomY = computeOuterBottomY(
      config.depth,
      config.dimensions.floorThickness,
    );
    const waterVolume = this.integrateWaterVolume(meshes, waterlineY);
    const outerEnvelopeVolume = boundary.outerArea * (deckY - outerBottomY);
    const freeboardVolume = boundary.innerArea * Math.max(0, deckY - waterlineY);
    const shellConcreteVolume = Math.max(
      0,
      outerEnvelopeVolume - waterVolume - freeboardVolume,
    );

    const metrics: PoolGeometryMetrics = {
      waterSurfaceArea: boundary.innerArea,
      waterVolume,
      shellConcreteVolume,
      minDepth: config.depth.shallowDepth,
      maxDepth: config.depth.deepDepth,
      boundingBox: computeBounds3D(
        meshes.shell?.positions ?? meshes.walls?.positions ?? [],
      ),
    };

    const ok = errors.length === 0;
    return {
      ok,
      stage: ok ? 'output-validated' : 'failed',
      config,
      options,
      boundary,
      meshes,
      metrics,
      errors,
      warnings,
      timingsMs,
    };
  }

  /**
   * Generates the 2D outer and inward-offset inner pool boundary contours.
   */
  generateBoundary(
    config: PoolConfiguration,
    optionOverrides?: Partial<GeometryOptions>,
  ): PoolBoundary {
    const options = resolveGeometryOptions({
      ...this.defaultOptions,
      ...optionOverrides,
    });
    const validation = this.validateConfig(config);
    if (!validation.valid || !validation.data) {
      throw new Error(
        `Invalid PoolConfiguration: ${validation.errors.map((e) => e.message).join('; ')}`,
      );
    }

    return this.buildBoundary(validation.data, options);
  }

  /**
   * Generates floor, floor underside, walls, coping top, and merged structural shell.
   */
  generateShellMeshes(
    config: PoolConfiguration,
    boundary: PoolBoundary,
    optionOverrides?: Partial<GeometryOptions>,
  ): PoolMeshSet {
    const options = resolveGeometryOptions({
      ...this.defaultOptions,
      ...optionOverrides,
    });

    const floor = this.floorGenerator.generateFloor(config, boundary, options);
    const floorUnderside = this.floorGenerator.generateFloorUnderside(
      config,
      boundary,
      options,
    );
    const walls = this.wallGenerator.generateWalls(config, boundary, options);
    const coping = this.wallGenerator.generateWallTop(config, boundary, options);
    const shell = mergeMeshBuffers('shell', [floor, floorUnderside, walls, coping]);

    return { floor, floorUnderside, walls, coping, shell };
  }

  private buildBoundaryCacheKey(
    config: PoolConfiguration,
    options: GeometryOptions,
  ): string {
    return JSON.stringify({
      shape: config.shape,
      length: config.dimensions.length,
      width: config.dimensions.width,
      wallThickness: config.dimensions.wallThickness,
      curveSegments: options.curveSegments,
      tolerance: options.tolerance,
      clipperScale: options.clipperScale,
      centerAtOrigin: options.centerAtOrigin,
    });
  }

  private getOrBuildBoundary(
    config: PoolConfiguration,
    options: GeometryOptions,
  ): { boundary: PoolBoundary; fromCache: boolean } {
    const key = this.buildBoundaryCacheKey(config, options);
    if (this.lastBoundary && this.lastBoundaryKey === key) {
      this.boundaryCacheHits++;
      return { boundary: this.lastBoundary, fromCache: true };
    }
    const boundary = this.buildBoundary(config, options);
    this.lastBoundaryKey = key;
    this.lastBoundary = boundary;
    this.lastBoundaryValidated = false;
    this.boundaryCacheMisses++;
    return { boundary, fromCache: false };
  }

  private buildBoundary(
    config: PoolConfiguration,
    options: GeometryOptions,
  ): PoolBoundary {
    const tol = resolveGeometryTolerances(options);
    const { shape, dimensions } = config;
    const wall = dimensions.wallThickness;

    if (shape.type === 'l-shape') {
      const notchLength =
        shape.verticalArmWidth !== undefined
          ? dimensions.length - shape.verticalArmWidth
          : shape.legLength;
      const notchWidth =
        shape.horizontalArmWidth !== undefined
          ? dimensions.width - shape.horizontalArmWidth
          : shape.legWidth;
      const verticalArm = dimensions.length - notchLength;
      const horizontalArm = dimensions.width - notchWidth;

      if (verticalArm <= wall * 2 + tol.positionEpsilon) {
        throw new Error(
          `L-shape vertical arm (${verticalArm.toFixed(3)} m) collapses under wallThickness (${wall.toFixed(3)} m).`,
        );
      }
      if (horizontalArm <= wall * 2 + tol.positionEpsilon) {
        throw new Error(
          `L-shape horizontal arm (${horizontalArm.toFixed(3)} m) collapses under wallThickness (${wall.toFixed(3)} m).`,
        );
      }
    }

    const outerContour = this.shapeGenerator.generateOuterContour(config, options);
    const outerReport = validatePolygon(outerContour, options, 'Outer boundary');
    if (!outerReport.valid) {
      throw new BoundaryValidationError(outerReport.errors);
    }

    const offsetOptions = {
      distance: -wall,
      joinType:
        shape.type === 'circle' || shape.type === 'oval'
          ? ('round' as const)
          : ('miter' as const),
      miterLimit: 4.0,
    };

    const innerRings = this.offsetProcessor.offsetContourAllRings
      ? this.offsetProcessor.offsetContourAllRings(outerContour, offsetOptions, options)
      : [this.offsetProcessor.offsetContour(outerContour, offsetOptions, options)];

    const offsetReport = validateOffsetResult(outerContour, innerRings, wall, options);
    if (!offsetReport.valid) {
      throw new BoundaryValidationError(offsetReport.errors);
    }

    const innerContour = innerRings[0];

    return {
      outerContour,
      innerContour,
      bounds: computeBounds2D(outerContour),
      outerArea: polygonArea(outerContour),
      innerArea: polygonArea(innerContour),
      outerPerimeter: polygonPerimeter(outerContour),
      innerPerimeter: polygonPerimeter(innerContour),
      windingOrder: 'ccw',
    };
  }

  /**
   * Computes exact water volume (m³) by integrating vertical triangular prisms
   * from each floor triangle up to `waterlineY`.
   */
  private integrateWaterVolume(meshes: PoolMeshSet, waterlineY: number): number {
    const floor = meshes.floor;
    if (!floor) return 0;

    const pos = floor.positions;
    const idx = floor.indices;
    let total = 0;

    for (let t = 0; t < idx.length; t += 3) {
      const i0 = idx[t] * 3;
      const i1 = idx[t + 1] * 3;
      const i2 = idx[t + 2] * 3;

      const x0 = pos[i0];
      const z0 = pos[i0 + 2];
      const x1 = pos[i1];
      const z1 = pos[i1 + 2];
      const x2 = pos[i2];
      const z2 = pos[i2 + 2];

      const area2D =
        0.5 * Math.abs((x1 - x0) * (z2 - z0) - (x2 - x0) * (z1 - z0));
      const d0 = Math.max(0, waterlineY - pos[i0 + 1]);
      const d1 = Math.max(0, waterlineY - pos[i1 + 1]);
      const d2 = Math.max(0, waterlineY - pos[i2 + 1]);
      total += area2D * ((d0 + d1 + d2) / 3);
    }

    return total;
  }
}

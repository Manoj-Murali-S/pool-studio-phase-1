# Geometry Contracts

All canonical contracts live under `src/engine/pool-geometry/types/` and are re-exported from `@/engine/pool-geometry` and `@/types`.

## Core Configuration Contracts

### `PoolShape`

A discriminated union keyed by `type: PoolShapeId`. Supported identifiers:

| `type` | Interface | Shape-Specific Fields | Cross-Field Rules |
| --- | --- | --- | --- |
| `'rectangle'` | `RectanglePoolShape` | `cornerRadius?: number` | `cornerRadius <= min(length, width) / 2` |
| `'square'` | `SquarePoolShape` | `cornerRadius?: number` | `length === width`, `cornerRadius <= min(length, width) / 2` |
| `'circle'` | `CirclePoolShape` | `radius?: number`, `segments?: number`, `orientationDeg?: number` | `length === width` (diameters along X and Z) |
| `'oval'` | `OvalPoolShape` | `majorRadius?: number`, `minorRadius?: number`, `segments?: number`, `orientationDeg?: number` | `length` = X diameter, `width` = Z diameter |
| `'l-shape'` | `LShapePoolShape` | `legLength: number`, `legWidth: number`, `horizontalArmWidth?: number`, `verticalArmWidth?: number`, `corner: LShapeCorner`, `cornerRadius?: number` | `legLength < length`, `legWidth < width`, arm widths match notch sums and exceed `2 * wallThickness` |
| `'freeform'` | `FreeformPoolShape` | `controlPoints: FreeformControlPoint[]`, `curveType?: FreeformCurveType`, `smooth?: boolean`, `tension?: number` | `3 <= controlPoints.length <= 512`, >= 3 distinct points, unique non-empty `id`s when provided, `0 <= tension <= 1` |

`LShapeCorner`: `'front-left' | 'front-right' | 'back-left' | 'back-right'`.

### `PoolDimensions`

| Field | Type | Meaning | Valid Bounds |
| --- | --- | --- | --- |
| `length` | `number` | Outer structural pool span along X (m) | `0.5 <= x <= 200` |
| `width` | `number` | Outer structural pool span along Z (m) | `0.5 <= z <= 200` |
| `wallThickness` | `number` | Structural perimeter wall thickness (m) | `0.05 <= t <= 2.0` (warning `< 0.12`) |
| `floorThickness` | `number` | Structural floor slab thickness (m) | `0.05 <= t <= 2.0` (warning `< 0.12`) |

### `PoolDepth`

| Field | Type | Meaning | Valid Bounds |
| --- | --- | --- | --- |
| `profile` | `'flat' \| 'sloped' \| 'linear-slope' \| 'shallow-to-deep' \| 'hopper'` | Depth transition profile along `slopeDirection` | Enum |
| `shallowDepth` | `number` | Minimum interior water depth below waterline (m) | `0.2 <= d <= 15.0` |
| `deepDepth` | `number` | Maximum interior water depth below waterline (m) | `0.2 <= d <= 15.0`, `>= shallowDepth` |
| `slopeDirection` | `'+x' \| '-x' \| '+z' \| '-z'`? | Cardinal direction from shallow end to deep end (default `'+x'`) | Enum |
| `slopeStartRatio` | `number?` | Start of slope transition along `slopeDirection` | `0 <= r <= 1` |
| `slopeEndRatio` | `number?` | End of slope transition along `slopeDirection` | `0 <= r <= 1`, `>= slopeStartRatio` |
| `deckElevation` | `number?` | Coping/deck Y datum (m) | Finite number (defaults to `0`) |
| `waterlineElevation` | `number?` | Waterline Y datum (m) | Finite number, `<= deckElevation` (defaults to `deckElevation`) |

For `profile === 'flat'`, `deepDepth` must equal `shallowDepth`. Depths convert to world-space Y via `y = waterlineElevation - depth`.

### `PoolConfiguration`

| Field | Type | Meaning |
| --- | --- | --- |
| `schemaVersion` | `number` | Positive integer schema version (default `1`) |
| `id` | `string` | Non-empty unique identifier |
| `name` | `string?` | Optional display label |
| `units` | `'m'` | Always `'m'` (canonical storage in metres) |
| `shape` | `PoolShape` | Discriminated shape descriptor |
| `dimensions` | `PoolDimensions` | Outer envelope and shell thickness measurements (m) |
| `depth` | `PoolDepth` | Depth profile parameters (m) |
| `metadata` | `Record<string, JsonValue>?` | Optional strictly JSON-serialisable metadata |

## Geometry Output & Runtime Contracts

### `GeometryOptions`

| Field | Default | Meaning |
| --- | --- | --- |
| `curveSegments` | `64` | Segment count for arcs, circles, ovals, and smooth curves (`8..512`) |
| `tolerance` | `1e-4` | Epsilon in metres for deduplication/colinearity checks |
| `clipperScale` | `10000` | Integer multiplier for `clipper2-ts` precision (`100..1_000_000`, 0.1 mm resolution) |
| `generateUVs` | `true` | Emit mesh UV arrays |
| `generateNormals` | `true` | Emit mesh vertex normal arrays |
| `centerAtOrigin` | `true` | Centre generated footprint at `(X = 0, Z = 0)` |
| `validateOutput` | `true` | Run post-generation `GeometryValidator` checks |
| `strictValidation` | `false` | Escalate warnings to errors when enabled |

### `PoolBoundary`

Contains `outerContour` (primary outer envelope), `innerContour` (inward offset by `wallThickness`), optional `holes`, `bounds` (`BoundingBox2D`), `innerArea`, `outerArea`, `innerPerimeter`, `outerPerimeter`, and `windingOrder` (`'ccw' | 'cw'`).

### `PoolMeshSet`

- `floor`: Internal basin floor (`+Y` normals, strictly inside `innerContour`).
- `floorUnderside?`: External floor slab underside (`-Y` normals, covering `outerContour`).
- `walls`: Perimeter structural walls (outer outward faces + inner inward faces).
- `coping?`: Wall top annular cap (`+Y` normals, `outerContour` minus `innerContour`).
- `shell?`: Combined structural shell merging `floor`, `floorUnderside`, `walls`, and `coping`.
- `waterSurface?`: Reserved for future phase.

### `PoolGeometryResult`

Returned by `PoolGeometryEngine.generate(config, options?)`:

- `ok: boolean`
- `stage: GeometryPipelineStage`
- `config: PoolConfiguration | null`
- `options: GeometryOptions`
- `boundary: PoolBoundary | null`
- `meshes: PoolMeshSet | null` (using pure `MeshBufferData` numeric arrays)
- `metrics: PoolGeometryMetrics | null`
- `errors: GeometryError[]`
- `warnings: GeometryWarning[]`
- `timingsMs?: Partial<Record<GeometryPipelineStage, number>>`

### `GeometryError` & `GeometryWarning`

Both include `code`, `severity` (`'error'` or `'warning'`), `message`, optional dot-separated `path` into `PoolConfiguration`, and optional JSON-safe `details`. `GeometryError` also includes `canonicalCode` mapped via `toCanonicalErrorCode(code)`:

| Canonical Code | Triggered For |
| --- | --- |
| `INVALID_DIMENSION` | Negative/zero/non-finite dimensions, wall/floor thickness violations, wall-distance proximity failures |
| `INVALID_BOUNDARY` | Duplicate/zero-length edges, zero-area polygon, reversed winding, containment breaches, invalid shape fields |
| `SELF_INTERSECTION` | Self-intersecting outer or inner polygon contours (reports exact `edgeA`/`edgeB`) |
| `OFFSET_COLLAPSE` | Collapsed inner contour, disconnected multi-island inward offsets, collapsing L-shape arms, internal span `< minInternalSpan` |
| `INVALID_DEPTH` | Invalid depth ranges, `deepDepth < shallowDepth`, `waterlineElevation > deckElevation`, out-of-range floor vertex Y |
| `DEGENERATE_MESH` | `NaN`/`Infinity` coordinates, duplicate triangle indices, inverted normals, degenerate triangles, missing surface sections, envelope mismatch |
| `INVALID_TRIANGULATION` | Invalid index buffer length, out-of-bounds indices, `earcut` triangulation failure |

### Central Tolerances (`GEOMETRY_TOLERANCES`)

Defined in `src/engine/pool-geometry/utils/tolerances.ts` and resolved via `resolveGeometryTolerances(options)`:
`positionEpsilon` (`1e-4` m), `edgeLengthEpsilon` (`1e-5` m), `areaEpsilon` (`1e-6` m²), `triangleArea2Epsilon` (`1e-8` m²), `normalLengthEpsilon` (`1e-3`), `verticalNormalYEpsilon` (`1e-3`), `intersectionEpsilon` (`1e-7` m), `contactEpsilon` (`2e-3` m), `boundsEpsilon` (`2e-3` m), `ratioEpsilon` (`1e-5`), `dimensionMatchEpsilon` (`1e-6` m), `minInternalSpan` (`0.2` m), `minWallThickness` (`0.05` m), `minFloorThickness` (`0.05` m).

## Serialisation Guarantees

Use the helpers in `src/engine/pool-geometry/utils/serialization.ts`:

- `serializePoolConfiguration(config, pretty?)` — validates via Zod then emits canonical JSON.
- `deserializePoolConfiguration(rawJson)` — parses JSON then validates via Zod.
- `clonePoolConfiguration(config)` — validated deep clone via JSON round-trip.
- `isStrictlySerializable(value)` — recursively rejects functions, symbols, `undefined`, `bigint`, `NaN`/`Infinity`, cycles, `Date`, `Map`, `Set`, and class instances (including Three.js objects).

## Engine Diagnostics & Cache API

- `engine.getCacheStats()` — returns `{ hits: number; misses: number }` for the selective `PoolBoundary` cache.
- `engine.clearCache()` — clears cached outer/inner contours and resets hit/miss counters.

# Geometry Architecture

## Design Principles

1. **Engine Independence:** `src/engine/pool-geometry/` has **zero runtime dependency on Three.js or React**. All geometry results use plain numeric arrays (`MeshBufferData`). Conversion to `THREE.BufferGeometry` happens exclusively in `src/lib/geometryAdapter.ts`.
2. **Strict Serialisability:** Every `PoolConfiguration` is strictly JSON-safe (enforced by Zod + `isStrictlySerializable`). No Three.js objects, functions, `Date`, `Map`, `Set`, or non-finite numbers are ever persisted.
3. **Deterministic & Cached Pipeline:** Given identical `PoolConfiguration` and `GeometryOptions`, `PoolGeometryEngine` emits identical outputs. `getOrBuildBoundary()` caches the last valid `PoolBoundary` keyed by shape + outer dimensions + `wallThickness` + boundary options so depth-only and floor-thickness-only edits skip outer-contour generation and Clipper2 polygon offsetting.
4. **Extensibility for Future Pool Systems:** Injectable generator/processor/validator interfaces and the pluggable `FreeformContourSampler` strategy allow future features (Bézier/Catmull-Rom splines, jacuzzis, kids' pools, overflow troughs, biopools, benches, and stairs) without breaking core engine contracts.

## Coordinate System & Conventions

- Right-handed Cartesian system: **X** = pool length, **Y** = vertical elevation (`+Y` up), **Z** = pool width.
- **Scale:** `1 world unit = 1 metre`. Canonical storage is strictly **metres**.
- **Datum:** Depths are stored as positive downward distances from `waterlineElevation` (defaults to `deckElevation` = `0`). Conversion: `y = waterlineElevation - depth`.
- **Outer-envelope sizing:** `dimensions.length` and `dimensions.width` define the **outer structural envelope**. `innerContour` is inset by `wallThickness` via `clipper2-ts` (never centre-based scaling).
- **Winding:** All primary 2D contours use `+Y` CCW winding (`signedArea3DCCW > 0`).

## Pipeline Stages

```text
PoolConfiguration (unknown / JSON)
        │
        ▼
[1] Config Validator (Zod v4 + engineering warnings)
        │
        ▼
[2] Boundary Cache Check (shape, outer L/W, wallThickness, tessellation opts)
    ├── HIT  ──► Reuse validated PoolBoundary
    └── MISS ──► ShapeBoundaryGenerator (all 6 shapes)
                 ──► validatePolygon(outer)
                 ──► ClipperPolygonOffsetProcessor (clipper2-ts, clipperScale=10000)
                 ──► validateOffsetResult (collapse, multi-island split, containment)
        │
        ├──► [3] FloorGeometryGenerator (clipper2-ts band slicing + earcut)
        │        ├── floor (+Y, strictly planar per band)
        │        └── floorUnderside (-Y, level foundation at minFloorY - floorThickness)
        └──► [4] WallGeometryGenerator (breakline-subdivided inner walls + outer walls + earcut coping)
        │
        ▼
[5] Shell Merge + Mesh & Structural Continuity Validator + Exact Prism Volume Integration
        │
        ▼
PoolGeometryResult { ok, stage, config, options, boundary, meshes, metrics, errors, warnings, timingsMs }
```

## Library Selection Notes

- **`clipper2-ts@3.0.1`:** Replaced `clipper2-js@1.2.4` during Phase 2 after discovering a critical C#-to-JS pass-by-value bug in `clipper2-js@1.2.4`'s `ClipperOffset.offsetPolygon` (`k = j` never updates caller's `prev` index). The swap also cleared all 3 transitive `npm audit` vulnerabilities (`0 vulnerabilities`).
- **`earcut@3.3.0`:** Used uniformly for floor bands (convex and concave), level underside, coping annular cap (outer contour with inner hole), water surface, and realistic patio deck apron.

## Rendering & Performance Separation

- **`src/components/viewport/PoolMeshRenderer.tsx`:** Splits GPU lifecycles into three independent `useMemo` + cleanup tiers:
  1. Procedural PBR `CanvasTexture` maps (rebuilt only on finish preset or mode switch).
  2. Reusable `MeshStandardMaterial` / `MeshBasicMaterial` instances (rebuilt only on mode/texture/section clipping change).
  3. `THREE.BufferGeometry` buffers (swapped and disposed strictly when `geometryResult.meshes` changes).
- **`src/components/studio/PoolStudioApp.tsx`:** Lazy-loads `PoolViewport` client-only via `next/dynamic` (`ssr: false`).
- **UI-only state** (`renderMode`, `cameraPreset`, `displayUnit`, `waterOptions`, `materialOptions`, `sectionView`, viewport toggles) never mutates `config`, never calls `PoolGeometryEngine.generate()`, and never pollutes undo/redo history.

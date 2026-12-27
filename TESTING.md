# Testing & Performance Report

## Test Suite Summary

Command: `npm test` (`vitest run`) — **12 test files, 69/69 tests passed** (2.71 s wall clock).

| File | Tests | Scope |
| --- | --- | --- |
| `src/engine/pool-geometry/tests/validation.test.ts` | 7 | Config validation, bounds, depth errors, warnings, engine facade |
| `src/engine/pool-geometry/tests/shapes.test.ts` | 6 | Shape-specific Zod rules across all 6 shapes |
| `src/engine/pool-geometry/tests/serialization.test.ts` | 5 | JSON round-trips, clone isolation, runtime-object rejection, `fast-check` property test |
| `src/engine/pool-geometry/tests/geometry.test.ts` | 8 | 8 × 4 m rect, 5 × 5 m square, 200 mm walls/floor, true offset vs centre scaling, `BufferGeometry` adapter, 50-run `fast-check` property test |
| `src/engine/pool-geometry/tests/advancedShapes.test.ts` | 8 | Circle/oval perimeters, Ramanujan approximation, L-shape quadrants & arm collapse, freeform CRUD, concave triangulation, CW → CCW normalisation |
| `src/engine/pool-geometry/tests/depthProfiles.test.ts` | 8 | Flat, linear slope, asymmetric shallow-to-deep 3-zone volume, 4 slope directions, waterline datum, variable thickness, irregular sloped pools, hopper |
| `src/engine/pool-geometry/tests/integrity.test.ts` | 7 | Central tolerances, canonical error mapping, duplicate/zero-length/zero-area/winding/self-intersection, disconnected dumbbell split, `NaN`/`Infinity`/inverted normals/degenerate triangles, 75-run valid rect & 40-run collapsing thickness `fast-check` tests |
| `src/engine/pool-geometry/tests/integration.test.ts` | 3 | Full `Config → Engine → BufferGeometry → THREE.Group` across 6 shapes × flat/sloped, selective boundary cache hits/misses, Zustand → real vertex buffer updates |
| `src/engine/pool-geometry/tests/performance.test.ts` | 3 | Interactive budget across all 6 shapes, rapid freeform drag previews, 200-run memory stability |
| `src/lib/units.test.ts` | 4 | `m`, `cm`, `mm`, `ft`, `in`, `ft-in` round-trips, carry-over rounding, string parsing, area/volume formatting |
| `src/lib/cameraPresets.test.ts` | 3 | Framing poses, projections, cardinal axes, and zoom scaling |
| `src/store/poolStudioStore.test.ts` | 7 | Shape switching, UI-only non-regeneration, dimension sync, invalid commit blocking, freeform live preview/revert, undo/redo, Realistic/Technical invariance |

## Static & Build Verification

- `npm run typecheck` (`tsc --noEmit`): **0 errors**
- `npm run lint` (`eslint`): **0 errors, 0 warnings**
- `npm run build` (`next build`, Turbopack): **Compiled in 8.0 s, TypeScript in 7.8 s, static prerender `/`, `/_not-found`, `/preview` in 532 ms**
- `npm audit`: **0 vulnerabilities**

## Measured Performance Benchmarks (Node.js v22, single-threaded)

| Operation | Measured Avg | p95 / Max |
| --- | --- | --- |
| Rectangle (rounded, 64 segs) cold gen | `7.693 ms` | p95 `15.559 ms` |
| Square (rounded, 64 segs) cold gen | `4.620 ms` | p95 `10.687 ms` |
| Circle (64 segs) cold gen | `4.878 ms` | p95 `10.940 ms` |
| Oval (64 segs) cold gen | `4.050 ms` | p95 `7.943 ms` |
| L-Shape cold gen | `1.345 ms` | p95 `5.741 ms` |
| Freeform (7 pts, concave, sloped) cold gen | `0.706 ms` | p95 `1.766 ms` |
| Selective depth-only edit (Freeform, 50 runs) | cold `0.749 ms` → cached `0.584 ms` | **1.28× faster** (skips Clipper2 + outer validation) |
| Freeform vertex drag preview (60 moves) | `0.949 ms` | max `5.566 ms` |
| Heap delta (200 sequential L-shape regens) | `29.96 MB` → `27.53 MB` | **`-2.43 MB`** (no unbounded leak) |

## Visual Validation Summary (Headless Chromium / WebGL)

- **Realistic Mode:** Verified Rectangle (8 × 4 m), L-Shape (10 × 6 m), Circle (6 × 6 m), and Freeform (9.3 × 5.6 m) — patio cutouts match outer contours cleanly, travertine coping, ceramic blue mosaic tiles, transparent reflective water, zero missing faces, zero console/runtime errors.
- **Technical Mode:** Verified blueprint grid, wireframe overlay, outer/inner outlines, RGB axes, all 6 crisp dimension tags (`L`, `W`, `WALL`, `SLAB`, `SHALLOW`, `DEEP`), orthographic `Top` / `Front` / `Side` / `Ortho` and `3D` return switching, and `Axis Z 50%` Section View cut showing wall thickness, floor slab, sloped floor, and water inside.
- **Minor non-blocking observations recorded:**
  - A very thin (~1–2 px) blue seam appears along the outer vertical lip of the coping ring meeting the patio deck on curved Realistic shapes.
  - In Technical Freeform mode, the `SLAB 0.20 m` tag floats below the bottom-right corner without a leader line.
  - In dev mode (`next dev`), the Next.js `"N"` dev badge overlaps the left edge of `"Shallow → Deep"` in the sidebar footer area (absent in production builds).

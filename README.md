# Pool Studio

Pool Studio is a professional parametric 3D swimming pool configurator built with Next.js (`16.5.3`), TypeScript, React Three Fiber, Three.js, Zustand, Zod v4, `clipper2-ts`, and `earcut`.

## Features Completed (Phases 1–8)

- **Framework-Agnostic Geometry Engine (`src/engine/pool-geometry/`):** Zero runtime dependency on React or Three.js. Runs identically in Node.js (Vitest), SSR, or client browsers.
- **Six Canonical Pool Shapes:** `rectangle`, `square`, `circle`, `oval`, `l-shape`, and `freeform` polygon — all flowing through one unified boundary, offsetting, floor, underside, wall, coping, and validation pipeline.
- **True Polygon Offsetting (`clipper2-ts`):** Exact integer-scaled inward offsetting (`clipperScale = 10000`, `0.1 mm` resolution) — never centre-based scaling.
- **Multi-Zone Depth Profiles:** `flat`, `linear-slope`, `shallow-to-deep`, `sloped`, and `hopper` across 4 cardinal slope directions (`+x`, `-x`, `+z`, `-z`) with waterline datum conversion and `clipper2-ts` planar band slicing.
- **Integrity Validation & Central Tolerances:** Centralised `GEOMETRY_TOLERANCES`, canonical error codes (`INVALID_DIMENSION`, `INVALID_BOUNDARY`, `SELF_INTERSECTION`, `OFFSET_COLLAPSE`, `INVALID_DEPTH`, `DEGENERATE_MESH`, `INVALID_TRIANGULATION`), disconnected multi-island offset detection, `NaN`/`Infinity`/normal/bounds/wall-floor contact checks.
- **Interactive 3D Editor:** Split CAD workspace at `/` with Zustand state store, undo/redo history, numeric controls with metric/imperial display (`m`, `cm`, `mm`, `ft`, `in`, `ft-in`, stored canonically in metres), `TransformControls` parametric dimension handles, and an aligned 3D freeform vertex editor with live valid/invalid drag previews.
- **Dual Visualisation Modes:** Non-destructive switching between **Realistic PBR** (procedural mosaic tiles, stone coping, concrete, sunlit patio surround, animated reflective water, ACES Filmic tone mapping, offline `<Environment>` lighting) and **Technical CAD** (wireframe overlay, outer/inner boundary outlines, blueprint grid, axes, 3D measurement tags, orthographic Top/Front/Side/Ortho/3D camera presets, and live Section View clipping).
- **Optimised Runtime:** Selective `PoolBoundary` caching inside `PoolGeometryEngine`, separated reusable PBR/CAD materials from `BufferGeometry` lifecycles in `PoolMeshRenderer`, proper GPU resource disposal, lazy client-only viewport loading (`next/dynamic` with `ssr: false`).

## Quick Start

```bash
npm install
npm run dev        # Start development server at http://localhost:3000
npm run build      # Production build (Next.js 16 Turbopack)
npm run typecheck  # TypeScript strict check (tsc --noEmit)
npm run lint       # ESLint check
npm test           # Run all 12 Vitest suites (69 tests)
```

## Documentation

- [GEOMETRY_ARCHITECTURE.md](./GEOMETRY_ARCHITECTURE.md) — Pipeline stages, module layout, coordinate rules, and optimisation strategy.
- [GEOMETRY_CONTRACTS.md](./GEOMETRY_CONTRACTS.md) — Canonical interfaces, shape parameters, error codes, and central tolerances.
- [TESTING.md](./TESTING.md) — Automated suites, integration tests, measured performance benchmarks, and visual validation summary.
- [DEVELOPMENT_STATUS.md](./DEVELOPMENT_STATUS.md) — Phase-by-phase completion log, limitations, and next recommended phase.

'use client';

import { Html, Line } from '@react-three/drei';
import { formatLength } from '@/lib/units';
import { usePoolStudioStore } from '@/store';

function AnnotationTag({
  position,
  label,
  value,
  accent = 'sky',
}: {
  position: [number, number, number];
  label: string;
  value: string;
  accent?: 'sky' | 'amber' | 'emerald' | 'slate';
}) {
  const borderClass =
    accent === 'amber'
      ? 'border-amber-400/60 text-amber-200'
      : accent === 'emerald'
        ? 'border-emerald-400/60 text-emerald-200'
        : accent === 'slate'
          ? 'border-slate-500/70 text-slate-200'
          : 'border-sky-400/60 text-sky-200';

  return (
    <Html position={position} center zIndexRange={[10, 0]}>
      <div
        className={`pointer-events-none whitespace-nowrap rounded border bg-slate-950/90 px-1.5 py-0.5 font-mono text-[10px] leading-tight shadow-md backdrop-blur ${borderClass}`}
      >
        <span className="mr-1 text-[9px] uppercase tracking-wider text-slate-400">
          {label}
        </span>
        <span className="font-semibold">{value}</span>
      </div>
    </Html>
  );
}

/**
 * Displays CAD measurement annotations directly in 3D space using active
 * metric/imperial display units: Length, Width, Wall, Floor, Shallow & Deep depths.
 */
export function DimensionAnnotations() {
  const showDimensions = usePoolStudioStore((s) => s.viewportOptions.showDimensions);
  const boundary = usePoolStudioStore((s) => s.geometryResult.boundary);
  const metrics = usePoolStudioStore((s) => s.geometryResult.metrics);
  const config = usePoolStudioStore((s) => s.config);
  const displayUnit = usePoolStudioStore((s) => s.displayUnit);

  if (!showDimensions || !boundary || !metrics) return null;

  const { bounds } = boundary;
  const bb = metrics.boundingBox;
  const deckY = config.depth.deckElevation ?? 0;
  const waterlineY = config.depth.waterlineElevation ?? deckY;
  const lengthM = bounds.maxX - bounds.minX;
  const widthM = bounds.maxZ - bounds.minZ;
  const cx = (bounds.minX + bounds.maxX) / 2;
  const cz = (bounds.minZ + bounds.maxZ) / 2;

  const offset = 0.75;
  const lenZ = bounds.maxZ + offset;
  const widX = bounds.maxX + offset;

  const innerBounds = {
    minX: Math.min(...boundary.innerContour.map((p) => p.x)),
    maxX: Math.max(...boundary.innerContour.map((p) => p.x)),
    minZ: Math.min(...boundary.innerContour.map((p) => p.z)),
    maxZ: Math.max(...boundary.innerContour.map((p) => p.z)),
  };

  const dir = config.depth.slopeDirection ?? '+x';
  const shallowPt: [number, number] =
    dir === '+x'
      ? [innerBounds.minX + 0.35, cz]
      : dir === '-x'
        ? [innerBounds.maxX - 0.35, cz]
        : dir === '+z'
          ? [cx, innerBounds.minZ + 0.35]
          : [cx, innerBounds.maxZ - 0.35];
  const deepPt: [number, number] =
    dir === '+x'
      ? [innerBounds.maxX - 0.35, cz]
      : dir === '-x'
        ? [innerBounds.minX + 0.35, cz]
        : dir === '+z'
          ? [cx, innerBounds.maxZ - 0.35]
          : [cx, innerBounds.minZ + 0.35];

  const shallowY = waterlineY - config.depth.shallowDepth;
  const deepY = waterlineY - config.depth.deepDepth;
  const outerBottomY = bb.min.y;
  const isFlat = config.depth.profile === 'flat';

  return (
    <group>
      {/* Length dimension line along +Z */}
      <Line
        points={[
          [bounds.minX, deckY + 0.05, lenZ],
          [bounds.maxX, deckY + 0.05, lenZ],
        ]}
        color="#38bdf8"
        lineWidth={1.5}
      />
      <Line
        points={[
          [bounds.minX, deckY + 0.05, bounds.maxZ],
          [bounds.minX, deckY + 0.05, lenZ + 0.12],
        ]}
        color="#38bdf8"
        lineWidth={1}
        transparent
        opacity={0.5}
      />
      <Line
        points={[
          [bounds.maxX, deckY + 0.05, bounds.maxZ],
          [bounds.maxX, deckY + 0.05, lenZ + 0.12],
        ]}
        color="#38bdf8"
        lineWidth={1}
        transparent
        opacity={0.5}
      />
      <AnnotationTag
        position={[cx, deckY + 0.12, lenZ]}
        label="L"
        value={formatLength(lengthM, displayUnit)}
        accent="sky"
      />

      {/* Width dimension line along +X */}
      <Line
        points={[
          [widX, deckY + 0.05, bounds.minZ],
          [widX, deckY + 0.05, bounds.maxZ],
        ]}
        color="#38bdf8"
        lineWidth={1.5}
      />
      <Line
        points={[
          [bounds.maxX, deckY + 0.05, bounds.minZ],
          [widX + 0.12, deckY + 0.05, bounds.minZ],
        ]}
        color="#38bdf8"
        lineWidth={1}
        transparent
        opacity={0.5}
      />
      <Line
        points={[
          [bounds.maxX, deckY + 0.05, bounds.maxZ],
          [widX + 0.12, deckY + 0.05, bounds.maxZ],
        ]}
        color="#38bdf8"
        lineWidth={1}
        transparent
        opacity={0.5}
      />
      <AnnotationTag
        position={[widX, deckY + 0.12, cz]}
        label="W"
        value={formatLength(widthM, displayUnit)}
        accent="sky"
      />

      {/* Wall thickness callout at back-left rim */}
      <AnnotationTag
        position={[bounds.minX - 0.15, deckY + 0.32, bounds.minZ - 0.15]}
        label="Wall"
        value={formatLength(config.dimensions.wallThickness, displayUnit)}
        accent="amber"
      />

      {/* Floor thickness callout at deep-end outer base */}
      <Line
        points={[
          [bounds.maxX + 0.18, deepY, bounds.maxZ],
          [bounds.maxX + 0.18, outerBottomY, bounds.maxZ],
        ]}
        color="#f59e0b"
        lineWidth={1.8}
      />
      <AnnotationTag
        position={[bounds.maxX + 0.45, (deepY + outerBottomY) / 2, bounds.maxZ]}
        label="Slab"
        value={formatLength(config.dimensions.floorThickness, displayUnit)}
        accent="amber"
      />

      {/* Shallow depth vertical indicator */}
      <Line
        points={[
          [shallowPt[0], waterlineY, shallowPt[1]],
          [shallowPt[0], shallowY, shallowPt[1]],
        ]}
        color="#10b981"
        lineWidth={1.6}
      />
      <AnnotationTag
        position={[shallowPt[0], (waterlineY + shallowY) / 2, shallowPt[1]]}
        label={isFlat ? 'D' : 'Shallow'}
        value={formatLength(config.depth.shallowDepth, displayUnit)}
        accent="emerald"
      />

      {/* Deep depth vertical indicator (shown for sloped profiles) */}
      {!isFlat && (
        <>
          <Line
            points={[
              [deepPt[0], waterlineY, deepPt[1]],
              [deepPt[0], deepY, deepPt[1]],
            ]}
            color="#10b981"
            lineWidth={1.6}
          />
          <AnnotationTag
            position={[deepPt[0], (waterlineY + deepY) / 2, deepPt[1]]}
            label="Deep"
            value={formatLength(config.depth.deepDepth, displayUnit)}
            accent="emerald"
          />
        </>
      )}
    </group>
  );
}

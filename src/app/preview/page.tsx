'use client';

import { useEffect, useMemo, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { Grid, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import {
  POOL_CONFIG_SCHEMA_VERSION,
  POOL_UNITS,
  PoolGeometryEngine,
  type PoolConfiguration,
  type PoolDepthProfile,
  type PoolSlopeDirection,
} from '@/engine/pool-geometry';
import { poolMeshSetToGroup } from '@/lib/geometryAdapter';

const SHAPE_PRESETS: Record<string, Omit<PoolConfiguration, 'depth'>> = {
  rectangle: {
    schemaVersion: POOL_CONFIG_SCHEMA_VERSION,
    id: 'preview-rect-8x4',
    name: 'Rectangle',
    units: POOL_UNITS,
    shape: { type: 'rectangle', cornerRadius: 0 },
    dimensions: { length: 8, width: 4, wallThickness: 0.2, floorThickness: 0.2 },
  },
  square: {
    schemaVersion: POOL_CONFIG_SCHEMA_VERSION,
    id: 'preview-sq-5x5',
    name: 'Square',
    units: POOL_UNITS,
    shape: { type: 'square', cornerRadius: 0 },
    dimensions: { length: 5, width: 5, wallThickness: 0.2, floorThickness: 0.2 },
  },
  circle: {
    schemaVersion: POOL_CONFIG_SCHEMA_VERSION,
    id: 'preview-circle-r3',
    name: 'Circle',
    units: POOL_UNITS,
    shape: { type: 'circle', radius: 3, segments: 64, orientationDeg: 0 },
    dimensions: { length: 6, width: 6, wallThickness: 0.2, floorThickness: 0.2 },
  },
  oval: {
    schemaVersion: POOL_CONFIG_SCHEMA_VERSION,
    id: 'preview-oval',
    name: 'Oval',
    units: POOL_UNITS,
    shape: { type: 'oval', majorRadius: 4.5, minorRadius: 2.5, segments: 64 },
    dimensions: { length: 9, width: 5, wallThickness: 0.2, floorThickness: 0.2 },
  },
  lShape: {
    schemaVersion: POOL_CONFIG_SCHEMA_VERSION,
    id: 'preview-l-shape',
    name: 'L-Shape',
    units: POOL_UNITS,
    shape: {
      type: 'l-shape',
      legLength: 4,
      legWidth: 3,
      verticalArmWidth: 6,
      horizontalArmWidth: 3,
      corner: 'front-right',
    },
    dimensions: { length: 10, width: 6, wallThickness: 0.2, floorThickness: 0.2 },
  },
  freeform: {
    schemaVersion: POOL_CONFIG_SCHEMA_VERSION,
    id: 'preview-freeform',
    name: 'Freeform',
    units: POOL_UNITS,
    shape: {
      type: 'freeform',
      curveType: 'polygon',
      controlPoints: [
        { id: 'p1', x: -4.5, z: -2.5 },
        { id: 'p2', x: -3.5, z: 2.5 },
        { id: 'p3', x: -0.5, z: 1.2 },
        { id: 'p4', x: 3.5, z: 2.8 },
        { id: 'p5', x: 4.8, z: -0.8 },
        { id: 'p6', x: 2.2, z: -2.8 },
        { id: 'p7', x: -1.5, z: -1.9 },
      ],
    },
    dimensions: { length: 9.3, width: 5.6, wallThickness: 0.2, floorThickness: 0.2 },
  },
};

const DEPTH_OPTIONS: Array<{ value: PoolDepthProfile; label: string }> = [
  { value: 'flat', label: 'Flat' },
  { value: 'linear-slope', label: 'Linear' },
  { value: 'shallow-to-deep', label: 'Shallow→Deep' },
  { value: 'hopper', label: 'Hopper' },
];

const DIRECTIONS: PoolSlopeDirection[] = ['+x', '-x', '+z', '-z'];

function PoolShellObject({
  config,
  wireframe,
}: {
  config: PoolConfiguration;
  wireframe: boolean;
}) {
  const { group, result } = useMemo(() => {
    const engine = new PoolGeometryEngine();
    const res = engine.generate(config);
    if (!res.ok || !res.meshes) return { group: null, result: res };

    const grp = poolMeshSetToGroup(res.meshes, {
      floor: new THREE.MeshStandardMaterial({
        color: 0x0ea5e9,
        roughness: 0.5,
        wireframe,
        side: THREE.FrontSide,
      }),
      floorUnderside: new THREE.MeshStandardMaterial({
        color: 0x334155,
        roughness: 0.8,
        wireframe,
        side: THREE.FrontSide,
      }),
      walls: new THREE.MeshStandardMaterial({
        color: 0x64748b,
        roughness: 0.65,
        wireframe,
        side: THREE.FrontSide,
      }),
      coping: new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        roughness: 0.45,
        wireframe,
        side: THREE.FrontSide,
      }),
    });

    return { group: grp, result: res };
  }, [config, wireframe]);

  useEffect(() => {
    return () => {
      if (!group) return;
      group.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material.dispose();
          }
        }
      });
    };
  }, [group]);

  if (!result.ok || !group) return null;
  return <primitive object={group} />;
}

export default function GeometryPreviewPage() {
  const [presetKey, setPresetKey] = useState<string>('freeform');
  const [profile, setProfile] = useState<PoolDepthProfile>('shallow-to-deep');
  const [slopeDirection, setSlopeDirection] = useState<PoolSlopeDirection>('+x');
  const [wireframe, setWireframe] = useState(false);

  const activeConfig = useMemo<PoolConfiguration>(() => {
    const base = SHAPE_PRESETS[presetKey];
    const isFlat = profile === 'flat';
    return {
      ...base,
      depth: {
        profile,
        shallowDepth: isFlat ? 1.5 : 1.0,
        deepDepth: isFlat ? 1.5 : 2.2,
        slopeDirection,
        slopeStartRatio: 0.25,
        slopeEndRatio: 0.75,
        deckElevation: 0,
      },
    };
  }, [presetKey, profile, slopeDirection]);

  const summary = useMemo(() => {
    const engine = new PoolGeometryEngine();
    return engine.generate(activeConfig);
  }, [activeConfig]);

  return (
    <div className="relative h-screen w-screen bg-slate-950 text-slate-100">
      <Canvas
        shadows
        camera={{ position: [9, 7.5, 10], fov: 42, near: 0.1, far: 100 }}
      >
        <color attach="background" args={['#0f172a']} />
        <ambientLight intensity={0.55} />
        <directionalLight position={[10, 14, 8]} intensity={1.15} castShadow />
        <directionalLight position={[-8, -6, -8]} intensity={0.35} />
        <PoolShellObject config={activeConfig} wireframe={wireframe} />
        <Grid
          position={[0, -2.5, 0]}
          args={[28, 28]}
          cellSize={1}
          sectionSize={5}
          cellColor="#1e293b"
          sectionColor="#334155"
          fadeDistance={34}
        />
        <OrbitControls makeDefault target={[0, -0.9, 0]} />
      </Canvas>

      <div className="absolute left-4 top-4 w-76 rounded-lg border border-slate-700 bg-slate-900/90 p-4 text-xs shadow-xl backdrop-blur">
        <h1 className="text-sm font-semibold text-white">
          Pool Studio — Depth & Shapes Preview
        </h1>
        <p className="mt-1 text-slate-400">
          Phase 4 verification: all 6 shapes × multi-zone depth profiles.
        </p>

        <div className="mt-3 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
          Shape
        </div>
        <div className="mt-1 flex flex-wrap gap-1.5">
          {Object.entries(SHAPE_PRESETS).map(([key, cfg]) => (
            <button
              key={key}
              type="button"
              onClick={() => setPresetKey(key)}
              className={`rounded px-2 py-1 font-medium transition ${
                presetKey === key
                  ? 'bg-sky-500 text-slate-950'
                  : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
              }`}
            >
              {cfg.name}
            </button>
          ))}
        </div>

        <div className="mt-3 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
          Depth Profile
        </div>
        <div className="mt-1 flex flex-wrap gap-1.5">
          {DEPTH_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setProfile(opt.value)}
              className={`rounded px-2 py-1 font-medium transition ${
                profile === opt.value
                  ? 'bg-emerald-500 text-slate-950'
                  : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="mt-3 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
          Slope Direction
        </div>
        <div className="mt-1 flex gap-1.5">
          {DIRECTIONS.map((dir) => (
            <button
              key={dir}
              type="button"
              onClick={() => setSlopeDirection(dir)}
              className={`rounded px-2.5 py-1 font-mono font-medium transition ${
                slopeDirection === dir
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
              }`}
            >
              {dir}
            </button>
          ))}
        </div>

        <label className="mt-3 flex items-center gap-2 text-slate-300">
          <input
            type="checkbox"
            checked={wireframe}
            onChange={(e) => setWireframe(e.target.checked)}
          />
          Wireframe overlay
        </label>

        {summary.ok && summary.boundary && summary.metrics && (
          <dl className="mt-3 grid grid-cols-2 gap-x-2 gap-y-1 border-t border-slate-700 pt-3 font-mono text-[11px]">
            <dt className="text-slate-400">Status</dt>
            <dd className="text-emerald-400">{summary.stage}</dd>
            <dt className="text-slate-400">Depth range</dt>
            <dd>
              {summary.metrics.minDepth.toFixed(1)}–{summary.metrics.maxDepth.toFixed(1)} m
            </dd>
            <dt className="text-slate-400">Inner area</dt>
            <dd>{summary.boundary.innerArea.toFixed(2)} m²</dd>
            <dt className="text-slate-400">Water volume</dt>
            <dd>{summary.metrics.waterVolume.toFixed(2)} m³</dd>
            <dt className="text-slate-400">Wall tris</dt>
            <dd>{(summary.meshes?.walls?.indices.length ?? 0) / 3}</dd>
            <dt className="text-slate-400">Floor tris</dt>
            <dd>{(summary.meshes?.floor?.indices.length ?? 0) / 3}</dd>
            <dt className="text-slate-400">Min Y / Max Y</dt>
            <dd>
              {summary.metrics.boundingBox.min.y.toFixed(2)} /{' '}
              {summary.metrics.boundingBox.max.y.toFixed(2)} m
            </dd>
          </dl>
        )}
      </div>
    </div>
  );
}

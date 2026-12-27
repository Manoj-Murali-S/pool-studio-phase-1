'use client';

import { useMemo } from 'react';
import { Canvas, type ThreeEvent } from '@react-three/fiber';
import { ContactShadows, Environment, Grid, Lightformer } from '@react-three/drei';
import * as THREE from 'three';
import type { CameraPresetId } from '@/lib/cameraPresets';
import { formatArea, formatLength, formatVolume } from '@/lib/units';
import { usePoolStudioStore } from '@/store';
import { CameraController } from './CameraController';
import { DimensionAnnotations } from './DimensionAnnotations';
import { DimensionHandles } from './DimensionHandles';
import { FreeformPointEditor } from './FreeformPointEditor';
import { PatioDeckSurround } from './PatioDeckSurround';
import { PoolMeshRenderer } from './PoolMeshRenderer';
import { TechnicalOverlay } from './TechnicalOverlay';
import { WaterSurface } from './WaterSurface';

const EMPTY_CLIPPING_PLANES: THREE.Plane[] = [];

const CAMERA_PRESETS: ReadonlyArray<{ id: CameraPresetId; label: string }> = [
  { id: 'perspective', label: '3D' },
  { id: 'orthographic', label: 'Ortho' },
  { id: 'top', label: 'Top' },
  { id: 'front', label: 'Front' },
  { id: 'side', label: 'Side' },
];

export function PoolViewport() {
  const shapeType = usePoolStudioStore((s) => s.config.shape.type);
  const deckY = usePoolStudioStore((s) => s.config.depth.deckElevation ?? 0);
  const geometryResult = usePoolStudioStore((s) => s.geometryResult);
  const displayUnit = usePoolStudioStore((s) => s.displayUnit);
  const renderMode = usePoolStudioStore((s) => s.renderMode);
  const cameraPreset = usePoolStudioStore((s) => s.cameraPreset);
  const sectionView = usePoolStudioStore((s) => s.sectionView);
  const viewportOptions = usePoolStudioStore((s) => s.viewportOptions);
  const validationErrors = usePoolStudioStore((s) => s.validationErrors);

  const setRenderMode = usePoolStudioStore((s) => s.setRenderMode);
  const setCameraPreset = usePoolStudioStore((s) => s.setCameraPreset);
  const setViewportOption = usePoolStudioStore((s) => s.setViewportOption);
  const addControlPoint = usePoolStudioStore((s) => s.addControlPoint);

  const isRealistic = renderMode === 'realistic';
  const floorMinY = geometryResult.metrics?.boundingBox.min.y ?? -1.7;
  const groundY = Math.min(floorMinY - 0.05, -0.05);

  const clippingPlanes = useMemo(() => {
    if (!sectionView.enabled || !geometryResult.metrics) return EMPTY_CLIPPING_PLANES;
    const bb = geometryResult.metrics.boundingBox;
    if (sectionView.axis === 'x') {
      const cutX = bb.min.x + sectionView.positionRatio * (bb.max.x - bb.min.x);
      return [new THREE.Plane(new THREE.Vector3(-1, 0, 0), cutX)];
    }
    const cutZ = bb.min.z + sectionView.positionRatio * (bb.max.z - bb.min.z);
    return [new THREE.Plane(new THREE.Vector3(0, 0, -1), cutZ)];
  }, [sectionView, geometryResult.metrics]);

  const handleGroundClick = (e: ThreeEvent<MouseEvent>) => {
    if (!viewportOptions.addPointMode || shapeType !== 'freeform') return;
    e.stopPropagation();

    const shape = usePoolStudioStore.getState().config.shape;
    let ox = 0;
    let oz = 0;
    if (shape.type === 'freeform' && shape.controlPoints.length > 0) {
      let minX = shape.controlPoints[0].x;
      let maxX = minX;
      let minZ = shape.controlPoints[0].z;
      let maxZ = minZ;
      for (let i = 1; i < shape.controlPoints.length; i++) {
        const p = shape.controlPoints[i];
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.z < minZ) minZ = p.z;
        if (p.z > maxZ) maxZ = p.z;
      }
      ox = -(minX + maxX) / 2;
      oz = -(minZ + maxZ) / 2;
    }

    const x = Math.round((e.point.x - ox) * 20) / 20;
    const z = Math.round((e.point.z - oz) * 20) / 20;
    addControlPoint({ x, z });
  };

  return (
    <div className="relative h-full w-full flex-1 bg-slate-950">
      <Canvas
        shadows
        dpr={[1, 2]}
        gl={{
          antialias: true,
          localClippingEnabled: true,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: isRealistic ? 1.08 : 1.0,
        }}
        className={viewportOptions.addPointMode ? 'cursor-crosshair' : undefined}
      >
        <color
          attach="background"
          args={[isRealistic ? '#c8dff0' : '#0b1120']}
        />
        {isRealistic ? (
          <fog attach="fog" args={['#cfe4f2', 32, 90]} />
        ) : (
          <fog attach="fog" args={['#0b1120', 40, 110]} />
        )}

        {/* Lightweight offline procedural studio sky environment for crisp water & tile reflections */}
        {isRealistic && (
          <Environment resolution={256} frames={1}>
            <Lightformer
              form="ring"
              intensity={1.5}
              color="#ffffff"
              position={[0, 12, 0]}
              rotation={[Math.PI / 2, 0, 0]}
              scale={18}
            />
            <Lightformer
              form="rect"
              intensity={2.2}
              color="#fff7ed"
              position={[14, 10, 10]}
              rotation={[0, -Math.PI / 3, 0]}
              scale={[12, 8, 1]}
            />
            <Lightformer
              form="rect"
              intensity={0.9}
              color="#93c5fd"
              position={[-12, 6, -8]}
              rotation={[0, Math.PI / 3, 0]}
              scale={[16, 10, 1]}
            />
            <Lightformer
              form="rect"
              intensity={0.5}
              color="#cbd5e1"
              position={[0, -6, 0]}
              rotation={[-Math.PI / 2, 0, 0]}
              scale={[30, 30, 1]}
            />
          </Environment>
        )}

        {/* Lighting rig */}
        <hemisphereLight
          args={
            isRealistic
              ? ['#e0f2fe', '#94a3b8', 0.85]
              : ['#e2e8f0', '#1e293b', 0.7]
          }
        />
        <directionalLight
          position={isRealistic ? [14, 20, 11] : [12, 18, 10]}
          intensity={isRealistic ? 1.85 : 1.15}
          color={isRealistic ? '#fffaf0' : '#f8fafc'}
          castShadow
          shadow-mapSize={[2048, 2048]}
          shadow-camera-left={-20}
          shadow-camera-right={20}
          shadow-camera-top={20}
          shadow-camera-bottom={-20}
          shadow-bias={-0.0004}
        />
        <directionalLight
          position={[-10, 6, -10]}
          intensity={isRealistic ? 0.45 : 0.35}
          color={isRealistic ? '#bae6fd' : '#94a3b8'}
        />

        {/* Structural Pool Shell & Dedicated Water Renderer */}
        <PoolMeshRenderer clippingPlanes={clippingPlanes} />
        <WaterSurface clippingPlanes={clippingPlanes} />
        <PatioDeckSurround clippingPlanes={clippingPlanes} />

        {/* Technical overlays & annotations */}
        <TechnicalOverlay />
        <DimensionAnnotations />

        {/* Direct 3D Editors */}
        <DimensionHandles />
        <FreeformPointEditor />

        {/* Optional Axis & Grid */}
        {viewportOptions.showAxes && (
          <group position={[0, deckY + 0.03, 0]}>
            <axesHelper args={[3.5]} />
          </group>
        )}

        {viewportOptions.showGrid && (
          <Grid
            position={[0, groundY + 0.02, 0]}
            args={[50, 50]}
            cellSize={1}
            sectionSize={5}
            cellColor={isRealistic ? '#94a3b8' : '#2d415c'}
            sectionColor={isRealistic ? '#64748b' : '#526f96'}
            fadeDistance={48}
            infiniteGrid
          />
        )}

        {/* Base ground plane */}
        {viewportOptions.showGround && (!isRealistic || sectionView.enabled) && (
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, groundY, 0]} receiveShadow>
            <planeGeometry args={[120, 120]} />
            <meshStandardMaterial
              color={isRealistic ? '#94a3b8' : '#0f172a'}
              roughness={0.95}
              metalness={0}
            />
          </mesh>
        )}

        {isRealistic && sectionView.enabled && (
          <ContactShadows
            position={[0, groundY + 0.01, 0]}
            opacity={0.35}
            scale={28}
            blur={2.2}
            far={8}
          />
        )}

        {/* Invisible deck-level raycast plane for click-to-add freeform vertices */}
        {viewportOptions.addPointMode && shapeType === 'freeform' && (
          <mesh
            rotation={[-Math.PI / 2, 0, 0]}
            position={[0, deckY + 0.12, 0]}
            onClick={handleGroundClick}
          >
            <planeGeometry args={[80, 80]} />
            <meshBasicMaterial visible={false} />
          </mesh>
        )}

        <CameraController />
      </Canvas>

      {/* Top-left live readout HUD */}
      {geometryResult.ok && geometryResult.boundary && geometryResult.metrics && (
        <div
          className={`pointer-events-none absolute left-4 top-4 flex flex-wrap gap-3 rounded-lg border px-3.5 py-2 text-[11px] shadow-sm backdrop-blur ${
            isRealistic
              ? 'border-white/50 bg-slate-900/75 text-slate-100'
              : 'border-slate-800/90 bg-slate-900/85 text-slate-100'
          }`}
        >
          <div>
            <span className="text-slate-400">Outer </span>
            <span className="font-mono font-medium">
              {formatLength(
                geometryResult.boundary.bounds.maxX - geometryResult.boundary.bounds.minX,
                displayUnit,
              )}{' '}
              ×{' '}
              {formatLength(
                geometryResult.boundary.bounds.maxZ - geometryResult.boundary.bounds.minZ,
                displayUnit,
              )}
            </span>
          </div>
          <div className="h-3.5 w-px bg-slate-700" />
          <div>
            <span className="text-slate-400">Area </span>
            <span className="font-mono font-medium text-sky-400">
              {formatArea(geometryResult.boundary.innerArea, displayUnit)}
            </span>
          </div>
          <div className="h-3.5 w-px bg-slate-700" />
          <div>
            <span className="text-slate-400">Volume </span>
            <span className="font-mono font-medium text-emerald-400">
              {formatVolume(geometryResult.metrics.waterVolume, displayUnit)}
            </span>
          </div>
        </div>
      )}

      {/* Top-right Realistic / Technical segmented mode switcher */}
      <div className="absolute right-4 top-4 flex items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-900/85 p-1 text-[11px] shadow-md backdrop-blur">
        <button
          type="button"
          onClick={() => setRenderMode('realistic')}
          className={`rounded-md px-3 py-1 font-medium transition ${
            isRealistic
              ? 'bg-sky-500 text-slate-950 shadow-sm'
              : 'text-slate-300 hover:bg-slate-800 hover:text-white'
          }`}
        >
          Realistic
        </button>
        <button
          type="button"
          onClick={() => setRenderMode('technical')}
          className={`rounded-md px-3 py-1 font-medium transition ${
            !isRealistic
              ? 'bg-amber-400 text-slate-950 shadow-sm'
              : 'text-slate-300 hover:bg-slate-800 hover:text-white'
          }`}
        >
          Technical
        </button>
      </div>

      {/* Invalid boundary live toast */}
      {validationErrors.length > 0 && (
        <div
          role="alert"
          className="absolute bottom-14 left-4 right-4 max-w-md rounded-lg border border-rose-500/60 bg-rose-950/90 px-3.5 py-2.5 text-xs text-rose-100 shadow-lg backdrop-blur"
        >
          <div className="font-semibold text-rose-300">
            Invalid geometry blocked ({validationErrors[0].canonicalCode ?? validationErrors[0].code})
          </div>
          <p className="mt-0.5 text-[11px] text-rose-200">{validationErrors[0].message}</p>
        </div>
      )}

      {/* Add-point mode badge */}
      {viewportOptions.addPointMode && shapeType === 'freeform' && (
        <div className="absolute left-4 top-16 rounded-md border border-emerald-500/50 bg-emerald-950/85 px-3 py-1.5 text-[11px] font-medium text-emerald-200 backdrop-blur">
          Click anywhere on the deck plane to append a control point
        </div>
      )}

      {/* Bottom-left camera preset bar */}
      <div className="absolute bottom-4 left-4 flex items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-900/85 p-1 text-[11px] shadow-md backdrop-blur">
        {CAMERA_PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setCameraPreset(p.id)}
            className={`rounded px-2.5 py-1 font-medium transition ${
              cameraPreset === p.id
                ? 'bg-slate-100 text-slate-950'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Bottom-right viewport toggles */}
      <div className="absolute bottom-4 right-4 flex flex-wrap items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-900/85 p-1 text-[11px] shadow-md backdrop-blur">
        {(
          [
            ['showGrid', 'Grid'],
            ['showAxes', 'Axes'],
            ['showWireframe', 'Wireframe'],
            ['showDimensions', 'Dims'],
            ['showDimensionHandles', 'Handles'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setViewportOption(key, !viewportOptions[key])}
            className={`rounded px-2 py-1 font-medium transition ${
              viewportOptions[key]
                ? 'bg-sky-500/25 text-sky-300 ring-1 ring-inset ring-sky-500/40'
                : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

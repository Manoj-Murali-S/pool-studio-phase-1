/**
 * Shared application-level TypeScript types.
 *
 * Re-exports canonical pool-geometry contracts for app-layer convenience.
 */
export type {
  BoundingBox2D,
  BoundingBox3D,
  GeometryError,
  GeometryErrorCode,
  GeometryOptions,
  GeometryPipelineStage,
  GeometryWarning,
  GeometryWarningCode,
  JsonPrimitive,
  JsonValue,
  LShapeCorner,
  MeshBufferData,
  Point2D,
  Point3D,
  PoolBoundary,
  PoolConfiguration,
  PoolDepth,
  PoolDepthProfile,
  PoolDimensions,
  PoolGeometryMetrics,
  PoolGeometryResult,
  PoolMeshSet,
  PoolShape,
  PoolShapeId,
  PoolUnit,
} from '@/engine/pool-geometry/types';

import {
  toCanonicalErrorCode,
  type GeometryError,
  type GeometryErrorCode,
  type GeometryWarning,
  type PoolConfiguration,
} from '../types';
import { poolConfigurationSchema } from '../schemas';

/** Structured outcome of validating an unknown PoolConfiguration payload. */
export interface ConfigurationValidationResult {
  valid: boolean;
  data: PoolConfiguration | null;
  errors: GeometryError[];
  warnings: GeometryWarning[];
}

function classifyIssueCode(path: string): GeometryErrorCode {
  if (path.startsWith('dimensions')) return 'INVALID_DIMENSIONS';
  if (path.startsWith('shape')) return 'INVALID_SHAPE';
  if (path.startsWith('depth')) return 'INVALID_DEPTH';
  return 'INVALID_CONFIG';
}

function collectConfigurationWarnings(config: PoolConfiguration): GeometryWarning[] {
  const warnings: GeometryWarning[] = [];

  if (config.dimensions.wallThickness < 0.12) {
    warnings.push({
      code: 'THIN_WALL',
      severity: 'warning',
      path: 'dimensions.wallThickness',
      message: `wallThickness (${config.dimensions.wallThickness} m) is unusually thin for a structural pool shell.`,
    });
  }

  if (config.dimensions.floorThickness < 0.12) {
    warnings.push({
      code: 'THIN_FLOOR',
      severity: 'warning',
      path: 'dimensions.floorThickness',
      message: `floorThickness (${config.dimensions.floorThickness} m) is unusually thin for a structural pool slab.`,
    });
  }

  const aspectRatio =
    Math.max(config.dimensions.length, config.dimensions.width) /
    Math.min(config.dimensions.length, config.dimensions.width);
  if (aspectRatio > 8) {
    warnings.push({
      code: 'EXTREME_ASPECT_RATIO',
      severity: 'warning',
      path: 'dimensions',
      message: `Pool aspect ratio (${aspectRatio.toFixed(1)}:1) exceeds typical lap-pool proportions.`,
    });
  }

  return warnings;
}

/**
 * Validate an arbitrary input against `poolConfigurationSchema` and collect
 * structured geometry errors and engineering warnings.
 */
export function validatePoolConfiguration(
  input: unknown,
): ConfigurationValidationResult {
  const parsed = poolConfigurationSchema.safeParse(input);

  if (!parsed.success) {
    const errors: GeometryError[] = parsed.error.issues.map((issue) => {
      const path = issue.path.map(String).join('.');
      const code = classifyIssueCode(path);
      return {
        code,
        canonicalCode: toCanonicalErrorCode(code),
        severity: 'error',
        message: issue.message,
        path: path || undefined,
      };
    });

    return {
      valid: false,
      data: null,
      errors,
      warnings: [],
    };
  }

  return {
    valid: true,
    data: parsed.data,
    errors: [],
    warnings: collectConfigurationWarnings(parsed.data),
  };
}

import type {
  CreativeMediaAsset,
  CreativeProject,
  CreativeScene,
} from './types';

const nonEmpty = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;

const validIsoDate = (value: string): boolean =>
  !Number.isNaN(Date.parse(value));

export function validateCreativeProject(project: CreativeProject): string[] {
  const errors: string[] = [];
  if (!nonEmpty(project.id)) errors.push('Project ID is required.');
  if (!nonEmpty(project.title)) errors.push('Project title is required.');
  if (!nonEmpty(project.primaryLanguage)) errors.push('Primary language is required.');
  if (!validIsoDate(project.createdAt)) errors.push('Created date must be a valid date.');
  if (!validIsoDate(project.updatedAt)) errors.push('Updated date must be a valid date.');
  if (Date.parse(project.updatedAt) < Date.parse(project.createdAt)) {
    errors.push('Updated date cannot be earlier than created date.');
  }
  return errors;
}

export function validateCreativeScene(scene: CreativeScene): string[] {
  const errors: string[] = [];
  if (!nonEmpty(scene.id)) errors.push('Scene ID is required.');
  if (!nonEmpty(scene.projectId)) errors.push('Scene project ID is required.');
  if (!Number.isInteger(scene.order) || scene.order < 1) errors.push('Scene order must be a positive integer.');
  if (!nonEmpty(scene.title)) errors.push('Scene title is required.');
  if (!Number.isFinite(scene.durationTargetMs) || scene.durationTargetMs <= 0) {
    errors.push('Scene duration must be greater than zero milliseconds.');
  }
  if (scene.factualClaimStatus === 'VERIFIED' && !nonEmpty(scene.evidenceNotes)) {
    errors.push('Verified factual claims must include an evidence note.');
  }
  return errors;
}

export function validateCreativeMediaAsset(asset: CreativeMediaAsset): string[] {
  const errors: string[] = [];
  if (!nonEmpty(asset.id)) errors.push('Asset ID is required.');
  if (!nonEmpty(asset.projectId)) errors.push('Asset project ID is required.');
  if (!nonEmpty(asset.title)) errors.push('Asset title is required.');
  if (!nonEmpty(asset.mimeType) || !asset.mimeType.includes('/')) {
    errors.push('Asset MIME type must be valid.');
  }
  if (!nonEmpty(asset.locator)) {
    errors.push('Asset locator is required.');
  } else if (/^https?:\/\//i.test(asset.locator)) {
    try {
      const parsed = new URL(asset.locator);
      if (parsed.protocol !== 'https:') errors.push('Remote asset URLs must use HTTPS.');
    } catch {
      errors.push('Remote asset URL is invalid.');
    }
  } else if (
    asset.locator.startsWith('/') ||
    /^[a-zA-Z]:[\\/]/.test(asset.locator) ||
    asset.locator.split(/[\\/]/).includes('..')
  ) {
    errors.push('Local asset locator must be a safe project-relative path.');
  }
  if (asset.durationMs !== undefined && (!Number.isFinite(asset.durationMs) || asset.durationMs < 0)) {
    errors.push('Asset duration cannot be negative.');
  }
  if (asset.evidenceClass === 'DOCUMENTARY' && !nonEmpty(asset.sourceUrl) && !nonEmpty(asset.creator)) {
    errors.push('Documentary assets require a source URL or creator/provenance record.');
  }
  if (
    asset.rightsStatus === 'CLEARED' &&
    !nonEmpty(asset.licence) &&
    !nonEmpty(asset.attribution)
  ) {
    errors.push('Cleared assets require licence or attribution details.');
  }
  return errors;
}

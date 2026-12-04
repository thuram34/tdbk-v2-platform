import { describe, expect, it } from 'vitest';
import {
  validateCreativeMediaAsset,
  validateCreativeProject,
  validateCreativeScene,
} from './validation';
import type { CreativeMediaAsset, CreativeProject, CreativeScene } from './types';

const project: CreativeProject = {
  id: 'project-1',
  title: 'Pwani Inasema',
  format: 'MUSIC_VIDEO',
  status: 'DRAFT',
  primaryLanguage: 'sw',
  aspectRatio: '16:9',
  frameRate: 25,
  createdAt: '2026-12-04T10:00:00.000Z',
  updatedAt: '2026-12-04T10:00:00.000Z',
};

const scene: CreativeScene = {
  id: 'scene-1',
  projectId: 'project-1',
  order: 1,
  title: 'Mwache Dam',
  durationTargetMs: 8000,
  narrationOrLyric: 'Tunataka maji',
  factualClaimStatus: 'ONGOING',
};

const asset: CreativeMediaAsset = {
  id: 'asset-1',
  projectId: 'project-1',
  title: 'Dam construction footage',
  kind: 'VIDEO',
  locator: 'media/mwache-dam.mp4',
  mimeType: 'video/mp4',
  sourceUrl: 'https://example.org/source',
  rightsStatus: 'PERMISSION_PENDING',
  evidenceClass: 'DOCUMENTARY',
  createdAt: '2026-12-04T10:00:00.000Z',
};

describe('Creative Studio domain validation', () => {
  it('accepts a well-formed project', () => {
    expect(validateCreativeProject(project)).toEqual([]);
  });

  it('rejects missing project title and invalid date order', () => {
    expect(validateCreativeProject({
      ...project,
      title: ' ',
      updatedAt: '2026-12-03T10:00:00.000Z',
    })).toEqual([
      'Project title is required.',
      'Updated date cannot be earlier than created date.',
    ]);
  });

  it('accepts a scene with a non-final factual status', () => {
    expect(validateCreativeScene(scene)).toEqual([]);
  });

  it('requires evidence notes when a claim is marked verified', () => {
    expect(validateCreativeScene({
      ...scene,
      factualClaimStatus: 'VERIFIED',
    })).toContain('Verified factual claims must include an evidence note.');
  });

  it('accepts a project-relative documentary asset with provenance', () => {
    expect(validateCreativeMediaAsset(asset)).toEqual([]);
  });

  it('rejects absolute local paths and parent traversal', () => {
    expect(validateCreativeMediaAsset({
      ...asset,
      locator: '../outside/footage.mp4',
    })).toContain('Local asset locator must be a safe project-relative path.');
    expect(validateCreativeMediaAsset({
      ...asset,
      locator: 'C:\\private\\footage.mp4',
    })).toContain('Local asset locator must be a safe project-relative path.');
  });

  it('requires documentary provenance and licence evidence for cleared assets', () => {
    expect(validateCreativeMediaAsset({
      ...asset,
      sourceUrl: undefined,
      creator: undefined,
      rightsStatus: 'CLEARED',
    })).toEqual(expect.arrayContaining([
      'Documentary assets require a source URL or creator/provenance record.',
      'Cleared assets require licence or attribution details.',
    ]));
  });

  it('rejects insecure remote asset URLs', () => {
    expect(validateCreativeMediaAsset({
      ...asset,
      locator: 'http://media.example.org/clip.mp4',
    })).toContain('Remote asset URLs must use HTTPS.');
  });
});

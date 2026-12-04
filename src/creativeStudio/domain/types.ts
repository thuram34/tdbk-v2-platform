export type CreativeProjectStatus = 'DRAFT' | 'IN_PRODUCTION' | 'IN_REVIEW' | 'PUBLISHED' | 'ARCHIVED';
export type CreativeProjectFormat = 'MUSIC_VIDEO' | 'DOCUMENTARY' | 'SHORT_FORM' | 'PODCAST' | 'AUDIO';
export type CreativeAssetKind = 'VIDEO' | 'IMAGE' | 'AUDIO' | 'DOCUMENT' | 'GRAPHIC';
export type CreativeEvidenceClass = 'DOCUMENTARY' | 'ILLUSTRATIVE' | 'REFERENCE';
export type CreativeClaimStatus = 'UNVERIFIED' | 'VERIFIED' | 'ONGOING' | 'PROPOSED' | 'DISPUTED' | 'NOT_APPLICABLE';
export type CreativeRightsStatus = 'CLEARED' | 'LICENSE_REQUIRED' | 'PERMISSION_PENDING' | 'PUBLIC_DOMAIN' | 'UNKNOWN';

export interface CreativeProject {
  id: string;
  title: string;
  format: CreativeProjectFormat;
  status: CreativeProjectStatus;
  primaryLanguage: string;
  aspectRatio: '16:9' | '9:16' | '1:1' | '4:3' | 'CUSTOM';
  frameRate: 24 | 25 | 30 | 50 | 60;
  createdAt: string;
  updatedAt: string;
}

export interface CreativeScene {
  id: string;
  projectId: string;
  order: number;
  title: string;
  durationTargetMs: number;
  narrationOrLyric?: string;
  location?: string;
  factualClaimStatus: CreativeClaimStatus;
  evidenceNotes?: string;
  notes?: string;
}

export interface CreativeMediaAsset {
  id: string;
  projectId: string;
  title: string;
  kind: CreativeAssetKind;
  /** Relative path inside the worker's project directory, or an HTTPS object URL. */
  locator: string;
  mimeType: string;
  durationMs?: number;
  sourceUrl?: string;
  creator?: string;
  rightsStatus: CreativeRightsStatus;
  licence?: string;
  attribution?: string;
  evidenceClass: CreativeEvidenceClass;
  checksum?: string;
  createdAt: string;
}

export interface CreativeSceneAssetLink {
  id: string;
  sceneId: string;
  assetId: string;
  purpose: 'PRIMARY_FOOTAGE' | 'B_ROLL' | 'AUDIO' | 'VOICEOVER' | 'GRAPHIC' | 'REFERENCE';
  inPointMs?: number;
  outPointMs?: number;
  order: number;
}

export interface CreativeProjectSnapshot {
  project: CreativeProject;
  scenes: CreativeScene[];
  assets: CreativeMediaAsset[];
  sceneAssetLinks: CreativeSceneAssetLink[];
}

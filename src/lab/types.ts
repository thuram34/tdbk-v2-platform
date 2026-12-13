/**
 * TDBK LAB — INTERNAL CONTROL-PLANE CONTRACTS
 *
 * These records describe TDBK-owned engineering projects and provider
 * environments. They are not tenant connector configuration.
 */

export type LabProjectClassification =
  | 'INTERNAL'
  | 'PILOT'
  | 'CUSTOMER_PRODUCTION'
  | 'ARCHIVED';

export type LabProjectStatus = 'ACTIVE' | 'PAUSED' | 'ARCHIVED';
export type LabEnvironmentClass = 'DEVELOPMENT' | 'STAGING' | 'PRODUCTION';
export type LabDeploymentPolicy = 'MANUAL' | 'APPROVAL_REQUIRED' | 'AUTOMATED';
export type LabEnvironmentStatus = 'REGISTERED' | 'READY' | 'BLOCKED' | 'RETIRED';

export interface LabProject {
  projectId: string;
  name: string;
  description: string;
  classification: LabProjectClassification;
  status: LabProjectStatus;
  repository: {
    provider: 'GITHUB';
    fullName: string;
    defaultBranch: string;
  };
  ownerId: string;
  createdAt: string;
  updatedAt: string;
  schemaVersion: 1;
}

export interface LabEnvironment {
  environmentId: string;
  projectId: string;
  name: string;
  environmentClass: LabEnvironmentClass;
  provider: 'FIREBASE' | 'GOOGLE_CLOUD' | 'CLOUDFLARE' | 'VERCEL' | 'NETLIFY' | 'OTHER';
  providerResourceId: string;
  region: string | null;
  deploymentPolicy: LabDeploymentPolicy;
  status: LabEnvironmentStatus;
  healthCheckUrl: string | null;
  rollbackReference: string | null;
  createdAt: string;
  updatedAt: string;
  schemaVersion: 1;
}

export interface RegisterLabProjectInput {
  projectId: string;
  name: string;
  description?: string;
  classification: LabProjectClassification;
  repositoryFullName: string;
  defaultBranch: string;
}

export interface RegisterLabEnvironmentInput {
  environmentId: string;
  projectId: string;
  name: string;
  environmentClass: LabEnvironmentClass;
  provider: LabEnvironment['provider'];
  providerResourceId: string;
  region?: string | null;
  deploymentPolicy?: LabDeploymentPolicy;
  healthCheckUrl?: string | null;
  rollbackReference?: string | null;
}

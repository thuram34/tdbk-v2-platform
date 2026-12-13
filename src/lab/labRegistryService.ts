import { auditLogger } from '../kernel/audit/auditLogger';
import { KernelError } from '../kernel/errors/kernelErrors';
import { SecurityContext } from '../kernel/types';
import { masterAuthority } from '../kernel/master/masterAuthority';
import { labRegistryRepository } from './repositories/labRegistryRepository';
import {
  LabEnvironment,
  LabProject,
  RegisterLabEnvironmentInput,
  RegisterLabProjectInput,
} from './types';

const ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_-]{1,63}$/;
const REPOSITORY_PATTERN = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

export class LabRegistryService {
  private assertInternalAuthority(context: SecurityContext, action: string): void {
    const principal = context.principal;
    const roles = Array.isArray(principal?.roles) ? principal.roles : [];
    const isMasterAdmin = masterAuthority.isMasterAdmin(principal);
    const isLabOperator = principal?.isMaster === true && roles.includes('TDBK_LAB_OPERATOR');

    if (!isMasterAdmin && !isLabOperator) {
      auditLogger.logEvent(
        'AUTHORIZATION_DENIED',
        principal?.id || 'ANONYMOUS',
        action,
        'tdbk_lab:control_plane',
        'DENIED',
        { tenantId: null, requestId: context.requestId, details: { reason: 'Internal TDBK Lab authority required' } },
      );
      throw new KernelError(
        'AUTHORIZATION_ERROR',
        'TDBK Lab is restricted to authorised internal platform operators.',
        403,
        context.requestId,
      );
    }
  }

  private validateId(value: string, field: string, requestId: string): void {
    if (!ID_PATTERN.test(value)) {
      throw new KernelError('VALIDATION_ERROR', `Invalid ${field}; use 2–64 letters, numbers, underscores or hyphens.`, 400, requestId);
    }
  }

  async registerProject(context: SecurityContext, input: RegisterLabProjectInput): Promise<LabProject> {
    this.assertInternalAuthority(context, 'LAB_REGISTER_PROJECT');
    this.validateId(input.projectId, 'projectId', context.requestId);
    if (!['INTERNAL', 'PILOT', 'CUSTOMER_PRODUCTION', 'ARCHIVED'].includes(input.classification)) {
      throw new KernelError('VALIDATION_ERROR', 'Invalid project classification.', 400, context.requestId);
    }
    if (!input.name?.trim() || input.name.trim().length > 120) {
      throw new KernelError('VALIDATION_ERROR', 'Project name is required and must be at most 120 characters.', 400, context.requestId);
    }
    if (!REPOSITORY_PATTERN.test(input.repositoryFullName)) {
      throw new KernelError('VALIDATION_ERROR', 'repositoryFullName must use owner/repository format.', 400, context.requestId);
    }
    if (!input.defaultBranch?.trim() || input.defaultBranch.length > 128) {
      throw new KernelError('VALIDATION_ERROR', 'A valid default branch is required.', 400, context.requestId);
    }

    const now = new Date().toISOString();
    const project: LabProject = {
      projectId: input.projectId,
      name: input.name.trim(),
      description: (input.description || '').trim(),
      classification: input.classification,
      status: input.classification === 'ARCHIVED' ? 'ARCHIVED' : 'ACTIVE',
      repository: {
        provider: 'GITHUB',
        fullName: input.repositoryFullName,
        defaultBranch: input.defaultBranch,
      },
      ownerId: context.principal.id,
      createdAt: now,
      updatedAt: now,
      schemaVersion: 1,
    };

    try {
      await labRegistryRepository.createProject(project);
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.startsWith('LAB_PROJECT_EXISTS:')) {
        throw new KernelError('CONFLICT', 'A TDBK Lab project with this ID already exists.', 409, context.requestId);
      }
      throw error;
    }

    auditLogger.logEvent(
      'MASTER_ACTION',
      context.principal.id,
      'LAB_REGISTER_PROJECT',
      `tdbk_lab:project:${project.projectId}`,
      'ALLOWED',
      {
        tenantId: null,
        requestId: context.requestId,
        details: {
          classification: project.classification,
          repository: project.repository.fullName,
        },
      },
    );
    return project;
  }

  async registerEnvironment(
    context: SecurityContext,
    input: RegisterLabEnvironmentInput,
  ): Promise<LabEnvironment> {
    this.assertInternalAuthority(context, 'LAB_REGISTER_ENVIRONMENT');
    this.validateId(input.projectId, 'projectId', context.requestId);
    this.validateId(input.environmentId, 'environmentId', context.requestId);
    if (!['DEVELOPMENT', 'STAGING', 'PRODUCTION'].includes(input.environmentClass)) {
      throw new KernelError('VALIDATION_ERROR', 'Invalid environment class.', 400, context.requestId);
    }
    if (!['FIREBASE', 'GOOGLE_CLOUD', 'CLOUDFLARE', 'VERCEL', 'NETLIFY', 'OTHER'].includes(input.provider)) {
      throw new KernelError('VALIDATION_ERROR', 'Invalid environment provider.', 400, context.requestId);
    }
    if (input.deploymentPolicy && !['MANUAL', 'APPROVAL_REQUIRED', 'AUTOMATED'].includes(input.deploymentPolicy)) {
      throw new KernelError('VALIDATION_ERROR', 'Invalid deployment policy.', 400, context.requestId);
    }
    if (!input.name?.trim() || input.name.trim().length > 120) {
      throw new KernelError('VALIDATION_ERROR', 'Environment name is required and must be at most 120 characters.', 400, context.requestId);
    }
    if (!input.providerResourceId?.trim() || input.providerResourceId.trim().length > 256) {
      throw new KernelError('VALIDATION_ERROR', 'A verified provider resource ID is required.', 400, context.requestId);
    }
    if (input.healthCheckUrl) {
      let parsed: URL;
      try { parsed = new URL(input.healthCheckUrl); } catch {
        throw new KernelError('VALIDATION_ERROR', 'healthCheckUrl must be a valid HTTPS URL.', 400, context.requestId);
      }
      if (parsed.protocol !== 'https:') {
        throw new KernelError('VALIDATION_ERROR', 'healthCheckUrl must use HTTPS.', 400, context.requestId);
      }
    }

    const now = new Date().toISOString();
    const environment: LabEnvironment = {
      environmentId: input.environmentId,
      projectId: input.projectId,
      name: input.name.trim(),
      environmentClass: input.environmentClass,
      provider: input.provider,
      providerResourceId: input.providerResourceId.trim(),
      region: input.region?.trim() || null,
      deploymentPolicy: input.deploymentPolicy || 'MANUAL',
      status: 'REGISTERED',
      healthCheckUrl: input.healthCheckUrl || null,
      rollbackReference: input.rollbackReference || null,
      createdAt: now,
      updatedAt: now,
      schemaVersion: 1,
    };

    try {
      await labRegistryRepository.createEnvironment(environment);
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.startsWith('LAB_ENVIRONMENT_EXISTS:')) {
        throw new KernelError('CONFLICT', 'This environment ID is already registered for the project.', 409, context.requestId);
      }
      if (message.startsWith('LAB_PROJECT_NOT_AVAILABLE:')) {
        throw new KernelError('NOT_FOUND', 'The parent project does not exist or is archived.', 404, context.requestId);
      }
      throw error;
    }

    auditLogger.logEvent(
      'MASTER_ACTION',
      context.principal.id,
      'LAB_REGISTER_ENVIRONMENT',
      `tdbk_lab:project:${environment.projectId}:environment:${environment.environmentId}`,
      'ALLOWED',
      {
        tenantId: null,
        requestId: context.requestId,
        details: {
          provider: environment.provider,
          environmentClass: environment.environmentClass,
          deploymentPolicy: environment.deploymentPolicy,
        },
      },
    );
    return environment;
  }

  async listProjects(context: SecurityContext): Promise<LabProject[]> {
    this.assertInternalAuthority(context, 'LAB_LIST_PROJECTS');
    return labRegistryRepository.listProjects();
  }

  async listEnvironments(context: SecurityContext, projectId: string): Promise<LabEnvironment[]> {
    this.assertInternalAuthority(context, 'LAB_LIST_ENVIRONMENTS');
    this.validateId(projectId, 'projectId', context.requestId);
    return labRegistryRepository.listEnvironments(projectId);
  }
}

export const labRegistryService = new LabRegistryService();

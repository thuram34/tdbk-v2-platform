import { beforeEach, describe, expect, it } from 'vitest';
import { firestoreClient } from '../../persistence/firestore/firestoreClient';
import { KernelError } from '../../kernel/errors/kernelErrors';
import { SecurityContext } from '../../kernel/types';
import { labRegistryService } from '../labRegistryService';

const makeContext = (roles: string[], isMaster = true): SecurityContext => ({
  requestId: 'req_lab_test',
  correlationId: 'corr_lab_test',
  timestamp: new Date().toISOString(),
  principal: {
    id: 'lab_test_operator',
    isMaster,
    tenantId: null,
    branchId: null,
    roles,
    permissions: [],
    authTime: Date.now(),
    tokenSource: 'JWT',
  },
  tenantContext: null,
  branchContext: null,
});

describe('TDBK Lab internal registry', () => {
  beforeEach(() => {
    firestoreClient.clearAllForTesting();
  });

  it('registers an internal project and persists it across simulated restart', async () => {
    const context = makeContext(['TDBK_LAB_OPERATOR']);
    const project = await labRegistryService.registerProject(context, {
      projectId: 'publisher',
      name: 'Publisher',
      classification: 'PILOT',
      repositoryFullName: 'TUMOS/Publisher-',
      defaultBranch: 'main',
    });

    expect(project.repository.fullName).toBe('TUMOS/Publisher-');
    firestoreClient.simulateServerRestart();

    const projects = await labRegistryService.listProjects(context);
    expect(projects).toHaveLength(1);
    expect(projects[0].projectId).toBe('publisher');
  });

  it('requires the parent project before registering an environment', async () => {
    const context = makeContext(['TDBK_LAB_OPERATOR']);
    await expect(labRegistryService.registerEnvironment(context, {
      environmentId: 'publisher-staging',
      projectId: 'publisher',
      name: 'Publisher Staging',
      environmentClass: 'STAGING',
      provider: 'FIREBASE',
      providerResourceId: 'verified-project-id',
    })).rejects.toMatchObject({ code: 'NOT_FOUND', statusCode: 404 });
  });

  it('registers environments under their owning project', async () => {
    const context = makeContext(['TDBK_LAB_OPERATOR']);
    await labRegistryService.registerProject(context, {
      projectId: 'publisher',
      name: 'Publisher',
      classification: 'PILOT',
      repositoryFullName: 'TUMOS/Publisher-',
      defaultBranch: 'main',
    });

    const environment = await labRegistryService.registerEnvironment(context, {
      environmentId: 'publisher-dev',
      projectId: 'publisher',
      name: 'Publisher Development',
      environmentClass: 'DEVELOPMENT',
      provider: 'FIREBASE',
      providerResourceId: 'verified-dev-project',
    });

    expect(environment.projectId).toBe('publisher');
    expect(await labRegistryService.listEnvironments(context, 'publisher')).toHaveLength(1);
  });

  it('rejects duplicate project IDs without overwriting the existing record', async () => {
    const context = makeContext(['TDBK_LAB_OPERATOR']);
    const input = {
      projectId: 'publisher',
      name: 'Publisher',
      classification: 'PILOT' as const,
      repositoryFullName: 'TUMOS/Publisher-',
      defaultBranch: 'main',
    };
    await labRegistryService.registerProject(context, input);
    await expect(labRegistryService.registerProject(context, { ...input, name: 'Different project' }))
      .rejects.toMatchObject({ code: 'CONFLICT', statusCode: 409 });
    expect((await labRegistryService.listProjects(context))[0].name).toBe('Publisher');
  });

  it('rejects tenant and non-master principals', async () => {
    const tenantContext = makeContext(['TENANT_ADMIN'], false);
    await expect(labRegistryService.listProjects(tenantContext))
      .rejects.toBeInstanceOf(KernelError);
    await expect(labRegistryService.listProjects(makeContext([], true)))
      .rejects.toMatchObject({ code: 'AUTHORIZATION_ERROR', statusCode: 403 });
  });

  it('rejects insecure health-check URLs', async () => {
    const context = makeContext(['TDBK_LAB_OPERATOR']);
    await labRegistryService.registerProject(context, {
      projectId: 'publisher',
      name: 'Publisher',
      classification: 'PILOT',
      repositoryFullName: 'TUMOS/Publisher-',
      defaultBranch: 'main',
    });
    await expect(labRegistryService.registerEnvironment(context, {
      environmentId: 'publisher-staging',
      projectId: 'publisher',
      name: 'Publisher Staging',
      environmentClass: 'STAGING',
      provider: 'FIREBASE',
      providerResourceId: 'verified-staging',
      healthCheckUrl: 'http://example.com/health',
    })).rejects.toMatchObject({ code: 'VALIDATION_ERROR', statusCode: 400 });
  });
});

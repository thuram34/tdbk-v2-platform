import { beforeEach, describe, expect, it } from 'vitest';
import type { DbkIdentity } from '../../platform/types';
import { firestoreClient } from '../../persistence/firestore/firestoreClient';
import { dbkRegistryRepository } from '../../persistence/firestore/repositories/dbkRegistryRepository';
import { tenantIsolation } from './tenantIsolation';

describe('authoritative tenant context resolution', () => {
  beforeEach(async () => {
    await firestoreClient.clearAllForTesting();
  });

  it('resolves the business name, blueprint and active status from the durable DBK registry', async () => {
    await dbkRegistryRepository.saveDbk('tenant_hardware_real', {
      dbkId: 'tenant_hardware_real',
      legalName: 'Mombasa Hardware Limited',
      displayName: 'Mombasa Hardware',
      blueprintId: 'hardware_v1',
      status: 'ACTIVE',
    } as DbkIdentity);

    await expect(tenantIsolation.resolvePersistentTenantContext('tenant_hardware_real')).resolves.toEqual({
      tenantId: 'tenant_hardware_real',
      name: 'Mombasa Hardware',
      blueprintId: 'hardware_v1',
      status: 'ACTIVE',
    });
  });

  it('does not fabricate a context for a tenant missing from the authoritative registry', async () => {
    await expect(tenantIsolation.resolvePersistentTenantContext('missing_tenant')).rejects.toThrow(
      "Tenant 'missing_tenant' does not exist in the authoritative DBK registry",
    );
  });

  it('maps suspended and archived DBKs to a non-active tenant context', async () => {
    await dbkRegistryRepository.saveDbk('tenant_archived', {
      dbkId: 'tenant_archived',
      legalName: 'Archived Business',
      blueprintId: 'hardware_v1',
      status: 'ARCHIVED',
    } as DbkIdentity);

    await expect(tenantIsolation.resolvePersistentTenantContext('tenant_archived')).resolves.toMatchObject({
      tenantId: 'tenant_archived',
      status: 'SUSPENDED',
    });
  });
});

import { beforeEach, describe, expect, it } from 'vitest';
import type { SecurityContext } from '../../kernel/types';
import { AuthorizationError, KernelError } from '../../kernel/errors/kernelErrors';
import { provisioningService } from '../provisioning/provisioningService';
import { firestoreClient } from '../../persistence/firestore/firestoreClient';
import { dbkRegistry } from '../dbkRegistry';

function ownerContext(): SecurityContext {
  return {
    requestId: 'subscription-boundary-test',
    correlationId: 'subscription-boundary-correlation',
    timestamp: new Date().toISOString(),
    principal: {
      id: 'owner-boundary-test',
      email: 'owner@tdbk.test',
      isMaster: false,
      tenantId: null,
      branchId: null,
      roles: ['BUSINESS_OWNER'],
      permissions: [],
      authTime: Math.floor(Date.now() / 1000),
      tokenSource: 'JWT',
    },
    tenantContext: null,
    branchContext: null,
  };
}

describe('provisioning subscription commercial boundary', () => {
  beforeEach(async () => {
    await firestoreClient.clearAllForTesting();
    dbkRegistry.clearStoreForTesting();
    provisioningService.clearStoreForTesting();
  });

  it.each(['FOUNDATION', 'GROWTH', 'PRO', 'ENTERPRISE'] as const)(
    'rejects owner provisioning for paid tier %s',
    async (tier) => {
      await expect(
        provisioningService.provisionDbk(ownerContext(), {
          legalName: 'Boundary Test Business',
          blueprintId: 'hardware_v1',
          subscriptionTier: tier,
          primaryBranchName: 'Mombasa',
          idempotencyKey: `subscription-boundary-${tier.toLowerCase()}`,
          dbkId: `subscription_boundary_${tier.toLowerCase()}`,
        }),
      ).rejects.toBeInstanceOf(AuthorizationError);
    },
  );

  it('persists selected optional capabilities as requests without activating them during provisioning', async () => {
    const result = await provisioningService.provisionDbk(ownerContext(), {
      legalName: 'Hardware Capability Request Test',
      blueprintId: 'hardware_v1',
      primaryBranchName: 'Mombasa',
      requestedCapabilityIds: ['supplier_purchase', 'etims_tax'],
      idempotencyKey: 'capability-request-persistence',
      dbkId: 'capability_request_persistence',
    });

    expect(result.success).toBe(true);
    const dbk = await dbkRegistry.getDbkInternal('capability_request_persistence');
    expect(dbk?.metadata.requestedCapabilityIds).toEqual(['etims_tax', 'supplier_purchase']);
    expect(dbk?.metadata.capabilityRequests).toEqual([
      expect.objectContaining({ capabilityId: 'etims_tax', status: 'REQUESTED', requestedBy: 'owner-boundary-test' }),
      expect.objectContaining({ capabilityId: 'supplier_purchase', status: 'REQUESTED', requestedBy: 'owner-boundary-test' }),
    ]);
  });

  it('rejects reuse of a provisioning idempotency key when onboarding details change', async () => {
    await provisioningService.provisionDbk(ownerContext(), {
      legalName: 'Idempotency Fingerprint Test',
      blueprintId: 'hardware_v1',
      primaryBranchName: 'Mombasa',
      requestedCapabilityIds: ['etims_tax'],
      idempotencyKey: 'provisioning-fingerprint-test',
      dbkId: 'provisioning_fingerprint_test',
    });

    await expect(
      provisioningService.provisionDbk(ownerContext(), {
        legalName: 'Idempotency Fingerprint Test',
        blueprintId: 'hardware_v1',
        primaryBranchName: 'Kilifi',
        requestedCapabilityIds: ['etims_tax'],
        idempotencyKey: 'provisioning-fingerprint-test',
        dbkId: 'provisioning_fingerprint_test',
      }),
    ).rejects.toBeInstanceOf(KernelError);
  });

  it('rejects capability requests that are not optional capabilities in the selected blueprint', async () => {
    await expect(
      provisioningService.provisionDbk(ownerContext(), {
        legalName: 'Invalid Capability Request Test',
        blueprintId: 'hardware_v1',
        primaryBranchName: 'Mombasa',
        requestedCapabilityIds: ['made_up_capability'],
        idempotencyKey: 'invalid-capability-request',
        dbkId: 'invalid_capability_request',
      }),
    ).rejects.toBeInstanceOf(KernelError);
  });

  it('defaults a new owner-provisioned DBK to FREE', async () => {
    const result = await provisioningService.provisionDbk(ownerContext(), {
      legalName: 'Default Free Tier Test',
      blueprintId: 'hardware_v1',
      primaryBranchName: 'Mombasa',
      idempotencyKey: 'subscription-boundary-default-free',
      dbkId: 'subscription_boundary_default_free',
    });
    expect(result.success).toBe(true);
    expect(result.subscriptionTier).toBe('FREE');
  });
});

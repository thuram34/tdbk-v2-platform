import { describe, expect, it } from 'vitest';
import { bridgeRegistry } from '../bridge/registry';

describe('bridge registry master authority', () => {
  const definition = {
    bridgeId: 'bridge_authority_contract_test',
    provider: 'TEST_PROVIDER',
    bridgeVersion: 'v1.0',
    capabilityId: 'test_capability',
    supportedOperations: [],
    status: 'DEFINED',
    configurationRequirements: [],
    healthStatus: 'UNAVAILABLE',
    registeredAt: '2026-12-05T00:00:00.000Z',
    sideEffectCapabilities: {
      providerIdempotency: false,
      providerReconciliation: false,
      automaticUnknownReplay: false,
      providerOperationIdentityRequired: true,
    },
  } as any;

  it('rejects a principal with only isMaster=true', () => {
    const context = {
      requestId: 'req_master_flag_only',
      principal: { id: 'flag-only', isMaster: true, roles: [], tenantId: null, permissions: [] },
    } as any;

    expect(() => bridgeRegistry.registerBridgeDefinition(context, definition)).toThrow(/Only Master Admin/);
  });

  it('rejects a principal with only the TDBK_MASTER_ADMIN role', () => {
    const context = {
      requestId: 'req_master_role_only',
      principal: { id: 'role-only', isMaster: false, roles: ['TDBK_MASTER_ADMIN'], tenantId: null, permissions: [] },
    } as any;

    expect(() => bridgeRegistry.registerBridgeDefinition(context, definition)).toThrow(/Only Master Admin/);
  });

  it('accepts the complete canonical master identity', () => {
    const context = {
      requestId: 'req_canonical_master',
      principal: { id: 'canonical-master', isMaster: true, roles: ['TDBK_MASTER_ADMIN'], tenantId: null, permissions: ['*'] },
    } as any;

    expect(() => bridgeRegistry.registerBridgeDefinition(context, definition)).not.toThrow();
  });
});

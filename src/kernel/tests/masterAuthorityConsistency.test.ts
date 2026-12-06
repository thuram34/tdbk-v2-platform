import { describe, expect, it } from 'vitest';
import { MasterAuthorityService } from '../master/masterAuthority';
import { RBACEngineService } from '../authorization/rbacEngine';
import { CapabilityRegistryService } from '../../capability/registry';

describe('canonical master authority contract', () => {
  const masterAuthority = new MasterAuthorityService();
  const rbac = new RBACEngineService();

  it('does not grant master or portfolio authority from the isMaster flag alone', () => {
    const principal = {
      id: 'flag-only',
      isMaster: true,
      tenantId: null,
      branchId: null,
      roles: ['STAFF'],
      permissions: [],
    } as any;

    expect(masterAuthority.isMasterAdmin(principal)).toBe(false);
    expect(masterAuthority.isOwnerPortfolio(principal)).toBe(false);
    expect(rbac.hasPermission(principal, 'platform:manage')).toBe(false);
  });

  it('does not grant master authority from the master role without the master claim', () => {
    const principal = {
      id: 'role-only',
      isMaster: false,
      tenantId: null,
      branchId: null,
      roles: ['TDBK_MASTER_ADMIN'],
      permissions: [],
    } as any;

    expect(masterAuthority.isMasterAdmin(principal)).toBe(false);
    expect(masterAuthority.isOwnerPortfolio(principal)).toBe(false);
    expect(rbac.hasPermission(principal, 'platform:manage')).toBe(false);
  });

  it('grants platform authority only when both canonical master signals are present', () => {
    const principal = {
      id: 'canonical-master',
      isMaster: true,
      tenantId: null,
      branchId: null,
      roles: ['TDBK_MASTER_ADMIN'],
      permissions: [],
    } as any;

    expect(masterAuthority.isMasterAdmin(principal)).toBe(true);
    expect(masterAuthority.isOwnerPortfolio(principal)).toBe(true);
    expect(rbac.hasPermission(principal, 'platform:manage')).toBe(true);
  });

  it('preserves Business Owner and Owner Operator portfolio classification without making either a platform master', () => {
    const owner = { id: 'owner', isMaster: false, roles: ['BUSINESS_OWNER'], permissions: [] } as any;
    const operator = { id: 'operator', isMaster: false, roles: ['OWNER_OPERATOR'], permissions: [] } as any;

    expect(masterAuthority.isOwnerPortfolio(owner)).toBe(true);
    expect(masterAuthority.isMasterAdmin(owner)).toBe(false);
    expect(masterAuthority.isOwnerPortfolio(operator)).toBe(true);
    expect(masterAuthority.isMasterAdmin(operator)).toBe(false);
  });
  it('does not let a raw master flag or wildcard permissions mutate the capability registry', () => {
    const registry = new CapabilityRegistryService();
    const flagOnly = {
      requestId: 'req_capability_flag_only',
      principal: {
        id: 'flag-only',
        isMaster: true,
        tenantId: null,
        branchId: null,
        roles: ['STAFF'],
        permissions: ['*'],
      },
    } as any;

    expect(() => registry.registerCapability(flagOnly, {
      capabilityId: 'unauthorized_test_capability',
      version: '1.0.0',
    } as any)).toThrow(/Master Authority Required/);
  });

});

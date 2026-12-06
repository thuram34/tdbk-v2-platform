import { describe, expect, it } from 'vitest';
import type { SecurityContext } from '../../kernel/types';
import { globalIncomeService } from './globalIncomeService';
import { buildOpportunityDeduplicationKey } from './deduplication';
import type { Opportunity } from './types';

describe('GlobalIncomeService tenant isolation', () => {
  it('rejects an opportunity whose ownerId differs from the authenticated tenant', async () => {
    const context: SecurityContext = {
      requestId: 'req_global_income_cross_tenant',
      correlationId: 'corr_global_income_cross_tenant',
      timestamp: new Date().toISOString(),
      principal: {
        id: 'tenant_alpha_staff',
        tenantId: 'tenant_alpha',
        branchId: 'branch_alpha',
        roles: ['STAFF'],
        permissions: [],
        isMaster: false,
        authTime: Date.now(),
        tokenSource: 'JWT',
      },
      tenantContext: {
        tenantId: 'tenant_alpha',
        name: 'Tenant Alpha',
        blueprintId: 'hardware_v1',
        status: 'ACTIVE',
      },
      branchContext: null,
    };

    const identity = {
      employerOrClient: 'Example Employer',
      roleOrProject: 'Operations Manager',
      sourceUrl: 'https://example.com/jobs/123',
    };
    const opportunity = {
      opportunityId: 'opp_cross_tenant_001',
      ownerId: 'tenant_beta',
      kind: 'EMPLOYMENT',
      channel: 'DIRECT',
      stage: 'DISCOVERED',
      verificationStatus: 'UNVERIFIED',
      identity,
      deduplicationKey: buildOpportunityDeduplicationKey(identity),
      title: 'Operations Manager',
      descriptionSnapshot: 'Cross-tenant regression fixture',
      geography: 'Kenya',
      compensationAmount: null,
      compensationCurrency: null,
      compensationPeriod: 'UNSPECIFIED',
      applicationCostAmount: null,
      applicationCostCurrency: null,
      evidence: [],
      hardExclusionReasons: [],
      score: null,
      nextAction: null,
      discoveredAt: new Date().toISOString(),
      lastVerifiedAt: null,
      expiresAt: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    } as unknown as Opportunity;

    await expect(globalIncomeService.createOpportunity(context, opportunity)).rejects.toThrow();
  });
});

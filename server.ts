import express, { Request, Response } from 'express';
import path from 'path';
import { randomUUID } from 'crypto';
import { createServer as createViteServer } from 'vite';
import { healthMonitoring } from './src/kernel/observability/health';
import { securityContextFactory } from './src/kernel/context/contextFactory';
import { rbacEngine } from './src/kernel/authorization/rbacEngine';
import { masterAuthority } from './src/kernel/master/masterAuthority';
import { tenantIsolation } from './src/kernel/tenancy/tenantIsolation';
import { branchAuthority } from './src/kernel/branch/branchAuthority';
import { auditLogger } from './src/kernel/audit/auditLogger';
import { tdbkIdentityService } from './src/kernel/identity/tdbkIdentityService';
import { phase0TestRunner } from './src/kernel/tests/phase0TestRunner';
import { KernelError, AuthorizationError } from './src/kernel/errors/kernelErrors';
import { blueprintRegistry } from './src/blueprint/registry';
import { businessDnaManager } from './src/blueprint/dnaManager';
import { blueprintCompiler } from './src/blueprint/compiler';
import { Phase1TestRunner } from './src/blueprint/tests/phase1TestRunner';
import { capabilityRegistry } from './src/capability/registry';
import { discoveryEngine } from './src/capability/discovery';
import { activationEvaluator } from './src/capability/evaluator';
import { capabilityRecommendationEngine } from './src/capability/recommendation';
import { dbkCapabilityManager } from './src/capability/dbkCapabilityManager';
import { entitlementEngine } from './src/capability/entitlement';
import { Phase2TestRunner } from './src/capability/tests/phase2TestRunner';
import { Phase3TestRunner } from './src/orchestration/tests/phase3TestRunner';
import { runPhase4TestSuite } from './src/platform/tests/phase4TestRunner';
import { runDbkProvisioningTestSuite } from './src/platform/tests/dbkProvisioningTestRunner';
import { provisioningService } from './src/platform/provisioning/provisioningService';
import { dbkRegistry } from './src/platform/dbkRegistry';
import { dbkLifecycleManager } from './src/platform/lifecycle/lifecycleManager';
import { experienceProjection } from './src/platform/projection/experienceProjection';
import { seedDemoDbks } from './src/platform/seeder';
import { runPhase5TestSuite } from './src/experience/tests/phase5TestRunner';
import { runMultiBusinessTestSuite } from './src/experience/tests/multiBusinessTestRunner';
import { experienceResolver } from './src/experience/experienceResolver';
import './src/orchestration/bridge/productionBridgeBootstrap';
import { entityEngine } from './src/experience/entity/entityEngine';
import { runPhase6TestSuite } from './src/document_ai/tests/phase6TestRunner';
import { documentIngestionService } from './src/document_ai/ingestion/documentIngestionService';
import { documentStore } from './src/document_ai/storage/documentStore';
import { documentLifecycleManager } from './src/document_ai/lifecycle/documentLifecycleManager';
import { documentClassifier } from './src/document_ai/extraction/documentClassifier';
import { documentExtractor } from './src/document_ai/extraction/documentExtractor';
import { aiProvider } from './src/document_ai/ai/aiProvider';
import { aiSecurityGuard } from './src/document_ai/ai/aiSecurityGuard';
import { aiCommandBoundary } from './src/document_ai/ai/aiCommandBoundary';
import { aiMemoryManager } from './src/document_ai/memory/aiMemoryManager';
import { roleBasedCoherenceEngine } from './src/coherence/roleBasedCoherenceEngine';
import { contributionDispatcher } from './src/coherence/contributionDispatcher';
import { capabilityAccessStore } from './src/coherence/approvalWorkflow';
import { multiSurfaceRenderer } from './src/coherence/multiSurfaceRenderer';
import { runCoherenceTestSuite } from './src/coherence/tests/coherenceTestRunner';
import { SurfaceType } from './src/coherence/types';
import { eventBus } from './src/orchestration/events/eventBus';
import { pubSubConsumer } from './src/orchestration/events/pubsubConsumer';
import { subscriptionRouter } from './src/platform/subscription/subscriptionRouter';
import { tdbkAgentRuntime } from './src/platform/agent/agentRuntime';
import { agentExecutionRepository } from './src/persistence/firestore/repositories/agentExecutionRepository';
import { flowOrchestrator } from './src/platform/flow/flowOrchestrator';
import { globalIncomeRouter } from './src/platform/globalIncome/globalIncomeRouter';
import { branchRepository } from './src/persistence/firestore/repositories/branchRepository';
import { dbkRegistryRepository } from './src/persistence/firestore/repositories/dbkRegistryRepository';
import { firestoreClient } from './src/persistence/firestore/firestoreClient';
import type { SecurityContext } from './src/kernel/types';

async function startServer() {
  // Explicit bootstrap boundary: Seed demo DBKs only in development, preview, or explicit flag
  if (process.env.NODE_ENV !== 'production' || process.env.SEED_DEMO_DBKS === 'true') {
    await seedDemoDbks();
  }

  const app = express();
  const PORT = process.env.NODE_ENV === 'production' && process.env.PORT ? Number(process.env.PORT) : 3000;

  app.use(express.json());

  pubSubConsumer.register(app);

  // Commercial subscription boundary: authentication is established by the router.
  app.use('/api/subscriptions', subscriptionRouter);

  // Global Income Engine — authenticated, tenant-scoped acquisition and application ledger.
  app.use('/api/global-income', globalIncomeRouter);

  // -------------------------------------------------------------
  // HEALTH & READINESS ENDPOINTS
  // -------------------------------------------------------------
  app.get('/api/health', async (req: Request, res: Response) => {
    res.json(healthMonitoring.getLiveStatus());
  });

  app.get('/api/health/live', async (req: Request, res: Response) => {
    res.json(healthMonitoring.getLiveStatus());
  });

  app.get('/api/health/ready', async (_req: Request, res: Response) => {
    const status = await healthMonitoring.getReadyStatus();
    res.status(status.status === 'HEALTHY' ? 200 : 503).json(status);
  });

  // -------------------------------------------------------------
  // KERNEL SECURITY CONTEXT & AUTHORIZATION ENDPOINTS
  // -------------------------------------------------------------
  app.get('/api/kernel/context', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const targetTenantId = req.query.tenantId as string;
      const targetBranchId = req.query.branchId as string;

      const context = await securityContextFactory.createSecurityContext({
        authHeader,
        targetTenantId,
        targetBranchId,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });

      res.json({ status: 'SUCCESS', securityContext: context });
    } catch (err) {
      if (err instanceof KernelError) {
        res.status(err.statusCode).json(err.toJSON());
      } else {
        res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: (err as Error).message } });
      }
    }
  });

  app.post('/api/kernel/authorize', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const { action, resource, tenantId, branchId, requiredRole, requiredPermission } = req.body;

      const context = await securityContextFactory.createSecurityContext({
        authHeader,
        targetTenantId: tenantId,
        targetBranchId: branchId,
        ipAddress: req.ip,
      });

      const result = await rbacEngine.authorizeAsync(context.principal, action, resource, {
        tenantId,
        branchId,
        requiredRole,
        requiredPermission,
        requestId: context.requestId,
      });

      res.json({ status: 'SUCCESS', result });
    } catch (err) {
      if (err instanceof KernelError) {
        res.status(err.statusCode).json(err.toJSON());
      } else {
        res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: (err as Error).message } });
      }
    }
  });

  // -------------------------------------------------------------
  // TDBK COMMAND AGENT
  // Authenticated instruction entry point. The agent may inspect and
  // diagnose within the caller's security context; mutation-capable
  // actions remain explicitly authorization-gated by the agent policy.
  // -------------------------------------------------------------
  app.post('/api/agent/command', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const context = await securityContextFactory.createSecurityContext({
        authHeader,
        targetTenantId: req.body?.tenantId,
        targetBranchId: req.body?.branchId,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });

      const text = typeof req.body?.instruction === 'string' ? req.body.instruction.trim() : '';
      if (!text) {
        return res.status(400).json({
          error: { code: 'VALIDATION_ERROR', message: 'instruction is required' },
        });
      }

      const flow = await flowOrchestrator.execute({
        flowId: context.requestId,
        name: 'agent-command',
        context,
        execute: async (_state, advance) => {
          return advance('RUNTIME', async () => ({
            stage: 'RUNTIME',
            status: 'COMPLETED',
            output: await tdbkAgentRuntime.run({
              instructionId: context.requestId,
              text,
              context,
              requestedAuthority: req.body?.requestedAuthority,
            }),
          }));
        },
      });

      return res.json({ status: 'SUCCESS', result: flow.output, flow: flow.state });
    } catch (err) {
      if (err instanceof KernelError) {
        return res.status(err.statusCode).json(err.toJSON());
      }
      return res.status(500).json({
        error: { code: 'INTERNAL_ERROR', message: (err as Error).message },
      });
    }
  });

  app.get('/api/agent/executions', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const tenantId = req.query.tenantId as string;
      const context = await securityContextFactory.createSecurityContext({
        authHeader,
        targetTenantId: tenantId,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });
      const effectiveTenantId = context.tenantContext?.tenantId || context.principal.tenantId;
      if (!effectiveTenantId) {
        return res.status(400).json({
          error: { code: 'TENANT_REQUIRED', message: 'tenantId is required for execution history.' },
        });
      }
      await masterAuthority.assertTenantAuthority(
        context.principal,
        effectiveTenantId,
        'READ_AGENT_EXECUTIONS',
        context.requestId,
      );
      const executions = await agentExecutionRepository.list(effectiveTenantId);
      return res.json({ status: 'SUCCESS', executions });
    } catch (err) {
      if (err instanceof KernelError) return res.status(err.statusCode).json(err.toJSON());
      return res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Unable to read agent execution history' } });
    }
  });

  // -------------------------------------------------------------
  // TDBK CONNECTOR CONFIGURATION PLANE
  // Configuration accepts only non-secret parameters and secret references.
  // Raw secret material is rejected by the configuration service.
  // -------------------------------------------------------------
  app.post('/api/connectors/configure', async (req: Request, res: Response) => {
    try {
      const context = await securityContextFactory.createSecurityContext({
        authHeader: req.headers.authorization,
        targetTenantId: req.body?.tenantId,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });
      const { connectorConfigurationService } = await import('./src/platform/connectors/connectorConfigurationService');
      const result = await connectorConfigurationService.configure(context, req.body);
      return res.status(result.created ? 201 : 200).json({ status: 'SUCCESS', ...result });
    } catch (err) {
      if (err instanceof KernelError) return res.status(err.statusCode).json(err.toJSON());
      return res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: (err as Error).message } });
    }
  });

  app.get('/api/connectors/:tenantId', async (req: Request, res: Response) => {
    try {
      const { tenantId } = req.params;
      const context = await securityContextFactory.createSecurityContext({
        authHeader: req.headers.authorization,
        targetTenantId: tenantId,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });
      const { connectorConfigurationService } = await import('./src/platform/connectors/connectorConfigurationService');
      const connections = await connectorConfigurationService.list(context, tenantId);
      return res.json({ status: 'SUCCESS', connections });
    } catch (err) {
      if (err instanceof KernelError) return res.status(err.statusCode).json(err.toJSON());
      return res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: (err as Error).message } });
    }
  });

  app.get('/api/connectors/:tenantId/:bridgeId', async (req: Request, res: Response) => {
    try {
      const { tenantId, bridgeId } = req.params;
      const context = await securityContextFactory.createSecurityContext({
        authHeader: req.headers.authorization,
        targetTenantId: tenantId,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });
      const { connectorConfigurationService } = await import('./src/platform/connectors/connectorConfigurationService');
      const connection = await connectorConfigurationService.get(context, tenantId, bridgeId);
      if (!connection) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Connector connection not found' } });
      return res.json({ status: 'SUCCESS', connection });
    } catch (err) {
      if (err instanceof KernelError) return res.status(err.statusCode).json(err.toJSON());
      return res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: (err as Error).message } });
    }
  });

  // -------------------------------------------------------------
  // MASTER & TENANT VERIFICATION ENDPOINTS
  // -------------------------------------------------------------
  app.get('/api/master/verify', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const context = await securityContextFactory.createSecurityContext({ authHeader, ipAddress: req.ip });
      masterAuthority.assertMasterAuthority(context.principal, 'VERIFY_MASTER', context.requestId);
      res.json({ status: 'SUCCESS', message: 'TDBK MASTER authority verified', principal: context.principal });
    } catch (err) {
      if (err instanceof KernelError) {
        res.status(err.statusCode).json(err.toJSON());
      } else {
        res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: (err as Error).message } });
      }
    }
  });

  app.get('/api/tenant/verify/:tenantId', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const tenantId = req.params.tenantId;
      const context = await securityContextFactory.createSecurityContext({ authHeader, targetTenantId: tenantId, ipAddress: req.ip });
      await masterAuthority.assertTenantAuthority(context.principal, tenantId, 'VERIFY_TENANT', context.requestId);
      const tenantCtx = tenantIsolation.resolveTenantContext(tenantId);
      res.json({ status: 'SUCCESS', tenantContext: tenantCtx, principal: context.principal });
    } catch (err) {
      if (err instanceof KernelError) {
        res.status(err.statusCode).json(err.toJSON());
      } else {
        res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: (err as Error).message } });
      }
    }
  });

  app.get('/api/audit/logs', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const tenantId = req.query.tenantId as string;
      if (!tenantId) {
        return res.status(400).json({ error: { code: 'TENANT_REQUIRED', message: 'tenantId is required' } });
      }
      const context = await securityContextFactory.createSecurityContext({
        authHeader, targetTenantId: tenantId, ipAddress: req.ip,
      });
      await masterAuthority.assertTenantAuthority(context.principal, tenantId, 'READ_AUDIT_LOGS', context.requestId);
      const events = await (await import('./src/persistence/firestore/repositories/auditRepository')).auditRepository.listAudits(tenantId, 50);
      return res.json({ status: 'SUCCESS', events });
    } catch (err) {
      if (err instanceof KernelError) return res.status(err.statusCode).json(err.toJSON());
      return res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Unable to read audit logs' } });
    }
  });

  // -------------------------------------------------------------
  // IDENTITY & CLAIMS MANAGEMENT ENDPOINTS
  // -------------------------------------------------------------
  app.post('/api/kernel/identity/provision', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const context = await securityContextFactory.createSecurityContext({
        authHeader,
        targetTenantId: req.body.tenantId,
        targetBranchId: req.body.branchId,
        ipAddress: req.ip,
      });

      const identity = await tdbkIdentityService.provisionTdbkIdentity(context, req.body);
      res.json({ status: 'SUCCESS', identity });
    } catch (err) {
      if (err instanceof KernelError) {
        res.status(err.statusCode).json(err.toJSON());
      } else {
        res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: (err as Error).message } });
      }
    }
  });

  app.post('/api/kernel/identity/promote-owner', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const context = await securityContextFactory.createSecurityContext({
        authHeader,
        ipAddress: req.ip,
      });

      const identity = await tdbkIdentityService.promoteToBusinessOwner(context, req.body);
      res.json({ status: 'SUCCESS', identity });
    } catch (err) {
      if (err instanceof KernelError) {
        res.status(err.statusCode).json(err.toJSON());
      } else {
        res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: (err as Error).message } });
      }
    }
  });

  app.post('/api/kernel/identity/promote-operator', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const { targetUid, tenantId, email } = req.body;
      const context = await securityContextFactory.createSecurityContext({
        authHeader,
        targetTenantId: tenantId,
        ipAddress: req.ip,
      });

      const identity = await tdbkIdentityService.promoteToOwnerOperator(context, targetUid, tenantId, email);
      res.json({ status: 'SUCCESS', identity });
    } catch (err) {
      if (err instanceof KernelError) {
        res.status(err.statusCode).json(err.toJSON());
      } else {
        res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: (err as Error).message } });
      }
    }
  });

  app.post('/api/kernel/identity/grant-master', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const { targetUid, email } = req.body;
      const context = await securityContextFactory.createSecurityContext({
        authHeader,
        ipAddress: req.ip,
      });

      const identity = await tdbkIdentityService.grantMasterAdmin(context, targetUid, email);
      res.json({ status: 'SUCCESS', identity });
    } catch (err) {
      if (err instanceof KernelError) {
        res.status(err.statusCode).json(err.toJSON());
      } else {
        res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: (err as Error).message } });
      }
    }
  });

  /**
   * FIRST-TIME CLIENT ONBOARDING
   *
   * Authenticated Firebase users can initialize only their own
   * first TDBK Business Owner identity.
   */
  app.post('/api/kernel/identity/initialize-owner', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;

      const context = await securityContextFactory.createSecurityContext({
        authHeader,
        ipAddress: req.ip,
      });

      const identity =
        await tdbkIdentityService.initializeOwnerIdentity(
          context
        );

      res.json({
        status: 'SUCCESS',
        identity,
      });
    } catch (err) {
      if (err instanceof KernelError) {
        res.status(err.statusCode).json(err.toJSON());
      } else if (err instanceof AuthorizationError) {
        res.status(403).json({
          error: {
            code: 'FORBIDDEN',
            message: err.message,
          },
        });
      } else {
        res.status(500).json({
          error: {
            code: 'INTERNAL_ERROR',
            message: (err as Error).message,
          },
        });
      }
    }
  });

  app.post('/api/kernel/identity/promote-business-owner', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const { targetUid, email, displayName } = req.body;

      const context = await securityContextFactory.createSecurityContext({
        authHeader,
        ipAddress: req.ip,
      });

      const identity = await tdbkIdentityService.promoteToBusinessOwner(context, {
        targetUid,
        email,
        displayName,
      });

      res.json({ status: 'SUCCESS', identity });
    } catch (err) {
      if (err instanceof KernelError) {
        res.status(err.statusCode).json(err.toJSON());
      } else if (err instanceof AuthorizationError) {
        res.status(403).json({
          error: {
            code: 'FORBIDDEN',
            message: err.message,
          },
        });
      } else {
        res.status(500).json({
          error: {
            code: 'INTERNAL_ERROR',
            message: (err as Error).message,
          },
        });
      }
    }
  });

  app.post('/api/kernel/identity/role', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const context = await securityContextFactory.createSecurityContext({
        authHeader,
        targetTenantId: req.body.tenantId,
        targetBranchId: req.body.branchId,
        ipAddress: req.ip,
      });

      const identity = await tdbkIdentityService.assignTenantRole(context, req.body);
      res.json({ status: 'SUCCESS', identity });
    } catch (err) {
      if (err instanceof KernelError) {
        res.status(err.statusCode).json(err.toJSON());
      } else {
        res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: (err as Error).message } });
      }
    }
  });

  app.post('/api/kernel/identity/revoke', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const context = await securityContextFactory.createSecurityContext({
        authHeader,
        targetTenantId: req.body.tenantId,
        ipAddress: req.ip,
      });

      const identity = await tdbkIdentityService.revokeRole(context, req.body);
      res.json({ status: 'SUCCESS', identity });
    } catch (err) {
      if (err instanceof KernelError) {
        res.status(err.statusCode).json(err.toJSON());
      } else {
        res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: (err as Error).message } });
      }
    }
  });

  app.post('/api/kernel/identity/bootstrap-master', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const context = await securityContextFactory.createSecurityContext({
        authHeader,
        ipAddress: req.ip,
      });

      const identity = await tdbkIdentityService.bootstrapProductionMaster(context);
      res.json({ status: 'SUCCESS', identity });
    } catch (err) {
      if (err instanceof KernelError) {
        res.status(err.statusCode).json(err.toJSON());
      } else if (err instanceof AuthorizationError) {
        res.status(403).json({ error: { code: 'FORBIDDEN', message: err.message } });
      } else {
        res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: (err as Error).message } });
      }
    }
  });

  app.get('/api/kernel/identity/:uid', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const context = await securityContextFactory.createSecurityContext({
        authHeader,
        ipAddress: req.ip,
      });

      const identity = await tdbkIdentityService.getIdentity(context, req.params.uid);
      if (!identity) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: `Identity '${req.params.uid}' not found` } });
      }
      res.json({ status: 'SUCCESS', identity });
    } catch (err) {
      if (err instanceof KernelError) {
        res.status(err.statusCode).json(err.toJSON());
      } else {
        res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: (err as Error).message } });
      }
    }
  });

  app.get('/api/kernel/identity', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const tenantId = req.query.tenantId as string;
      const context = await securityContextFactory.createSecurityContext({
        authHeader,
        targetTenantId: tenantId,
        ipAddress: req.ip,
      });

      const identities = await tdbkIdentityService.listIdentities(context, tenantId);
      res.json({ status: 'SUCCESS', identities });
    } catch (err) {
      if (err instanceof KernelError) {
        res.status(err.statusCode).json(err.toJSON());
      } else {
        res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: (err as Error).message } });
      }
    }
  });

  // Test runner APIs remain registered for local developer tooling, but are
  // centrally blocked unless explicitly enabled outside production.
  // This guard covers every /api/test/* route, including future test runners.
  app.use('/api/test', (req: Request, res: Response, next) => {
    const enabled = process.env.NODE_ENV !== 'production' || process.env.ENABLE_TEST_API === 'true';
    if (!enabled) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Not found' } });
    }
    return next();
  });

  app.post('/api/test/phase0', async (req: Request, res: Response) => {
    const testSummary = await phase0TestRunner.runAllTests();
    res.json({ status: 'SUCCESS', summary: testSummary });
  });

  // -------------------------------------------------------------
  // PHASE 1: BLUEPRINT & BUSINESS DNA ENDPOINTS
  // -------------------------------------------------------------
  app.get('/api/blueprints', async (req: Request, res: Response) => {
    res.json({ status: 'SUCCESS', blueprints: blueprintRegistry.getAllBlueprints() });
  });

  app.get('/api/blueprints/:id', async (req: Request, res: Response) => {
    const version = req.query.version as string;
    const blueprint = blueprintRegistry.getBlueprint(req.params.id, version);
    if (!blueprint) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: `Blueprint '${req.params.id}' not found` } });
      return;
    }
    res.json({ status: 'SUCCESS', blueprint });
  });

  app.patch('/api/dna/:dbkId/business-context', async (req: Request, res: Response) => {
    try {
      const { dbkId } = req.params;
      const context = await securityContextFactory.createSecurityContext({
        authHeader: req.headers.authorization,
        targetTenantId: dbkId,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });
      const dna = await businessDnaManager.updateBusinessContextNarrative(
        context,
        dbkId,
        typeof req.body?.narrative === 'string' ? req.body.narrative : ''
      );
      return res.json({ status: 'SUCCESS', dna });
    } catch (err) {
      if (err instanceof KernelError) return res.status(err.statusCode).json(err.toJSON());
      return res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Unable to update Business Context narrative' } });
    }
  });

  app.get('/api/dna/:dbkId/recommendations', async (req: Request, res: Response) => {
    try {
      const { dbkId } = req.params;
      const context = await securityContextFactory.createSecurityContext({
        authHeader: req.headers.authorization,
        targetTenantId: dbkId,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });
      const recommendations = await capabilityRecommendationEngine.recommendForDbk(context, dbkId);
      return res.json({ status: 'SUCCESS', ...recommendations });
    } catch (err) {
      if (err instanceof KernelError) return res.status(err.statusCode).json(err.toJSON());
      return res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Unable to generate capability recommendations' } });
    }
  });

  app.get('/api/dna/:dbkId', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const context = await securityContextFactory.createSecurityContext({
        authHeader,
        targetTenantId: req.params.dbkId,
        ipAddress: req.ip,
      });
      const dna = await businessDnaManager.getPersistentBusinessDna(context, req.params.dbkId);
      res.json({ status: 'SUCCESS', dna });
    } catch (err) {
      if (err instanceof KernelError) {
        res.status(err.statusCode).json(err.toJSON());
      } else {
        res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: (err as Error).message } });
      }
    }
  });

  app.post('/api/dna/bind', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const { dbkId, businessName, blueprintId, blueprintVersion, branchTopology } = req.body;

      const context = await securityContextFactory.createSecurityContext({
        authHeader,
        targetTenantId: dbkId,
        ipAddress: req.ip,
      });

      const dna = await businessDnaManager.bindBlueprintToDbkPersistent(
        context,
        dbkId,
        businessName,
        blueprintId,
        blueprintVersion,
        branchTopology
      );

      res.json({ status: 'SUCCESS', dna });
    } catch (err) {
      if (err instanceof KernelError) {
        res.status(err.statusCode).json(err.toJSON());
      } else {
        res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: (err as Error).message } });
      }
    }
  });

  app.post('/api/blueprint/compile', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const { dbkId } = req.body;

      const context = await securityContextFactory.createSecurityContext({
        authHeader,
        targetTenantId: dbkId,
        ipAddress: req.ip,
      });

      const workspace = await blueprintCompiler.compilePersistentWorkspace(context, dbkId);
      res.json({ status: 'SUCCESS', workspace });
    } catch (err) {
      if (err instanceof KernelError) {
        res.status(err.statusCode).json(err.toJSON());
      } else {
        res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: (err as Error).message } });
      }
    }
  });

  app.post('/api/test/phase1', async (req: Request, res: Response) => {
    const summary = await Phase1TestRunner.runAllTests();
    res.json({ status: 'SUCCESS', summary });
  });

  // -------------------------------------------------------------
  // PHASE 2: CAPABILITY & ENTITLEMENT ENDPOINTS
  // -------------------------------------------------------------
  app.get('/api/capability/catalog', async (req: Request, res: Response) => {
    res.json({ status: 'SUCCESS', capabilities: capabilityRegistry.getAllCapabilities() });
  });

  app.get('/api/capability/discover/:dbkId', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const context = await securityContextFactory.createSecurityContext({
        authHeader,
        targetTenantId: req.params.dbkId,
        ipAddress: req.ip,
      });

      const surface = await discoveryEngine.discoverPersistentCapabilitiesForDbk(context, req.params.dbkId);
      res.json({ status: 'SUCCESS', discoverySurface: surface });
    } catch (err) {
      if (err instanceof KernelError) {
        res.status(err.statusCode).json(err.toJSON());
      } else {
        res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: (err as Error).message } });
      }
    }
  });

  app.post('/api/capability/enable', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const { dbkId, capabilityId } = req.body;

      const context = await securityContextFactory.createSecurityContext({
        authHeader,
        targetTenantId: dbkId,
        ipAddress: req.ip,
      });

      const dna = await businessDnaManager.getPersistentBusinessDna(context, dbkId);
      const decision = await activationEvaluator.evaluatePersistentActivation(context, dbkId, capabilityId, dna);
      if (!decision.allowed) {
        res.status(403).json({ status: 'DENIED', decision });
        return;
      }

      const cap = capabilityRegistry.getCapability(capabilityId);
      if (!cap) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: `Capability '${capabilityId}' not found` } });
      }
      await dbkCapabilityManager.hydratePersistentCapability(context, dbkId, capabilityId);
      const record = await dbkCapabilityManager.persistCapabilityRecord(
        context,
        dbkCapabilityManager.enableCapability(
          context,
          dbkId,
          capabilityId,
          'ENTITLED',
          cap.configurationSchema.requiresConfiguration
        )
      );

      res.json({ status: 'SUCCESS', decision, record });
    } catch (err) {
      if (err instanceof KernelError) {
        res.status(err.statusCode).json(err.toJSON());
      } else {
        res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: (err as Error).message } });
      }
    }
  });

  app.post('/api/capability/configure', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const { dbkId, capabilityId, configData } = req.body;

      const context = await securityContextFactory.createSecurityContext({
        authHeader,
        targetTenantId: dbkId,
        ipAddress: req.ip,
      });

      await dbkCapabilityManager.hydratePersistentCapability(context, dbkId, capabilityId);
      const record = await dbkCapabilityManager.persistCapabilityRecord(
        context,
        dbkCapabilityManager.configureCapability(context, dbkId, capabilityId, configData)
      );
      res.json({ status: 'SUCCESS', record });
    } catch (err) {
      if (err instanceof KernelError) {
        res.status(err.statusCode).json(err.toJSON());
      } else {
        res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: (err as Error).message } });
      }
    }
  });

  app.post('/api/capability/disable', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const { dbkId, capabilityId } = req.body;

      const context = await securityContextFactory.createSecurityContext({
        authHeader,
        targetTenantId: dbkId,
        ipAddress: req.ip,
      });

      await dbkCapabilityManager.hydratePersistentCapability(context, dbkId, capabilityId);
      const record = await dbkCapabilityManager.persistCapabilityRecord(
        context,
        dbkCapabilityManager.disableCapability(context, dbkId, capabilityId)
      );
      res.json({ status: 'SUCCESS', record });
    } catch (err) {
      if (err instanceof KernelError) {
        res.status(err.statusCode).json(err.toJSON());
      } else {
        res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: (err as Error).message } });
      }
    }
  });

  app.post('/api/capability/tier', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const { dbkId, tier } = req.body;
      if (!dbkId || !tier) {
        return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'dbkId and tier are required' } });
      }

      const context = await securityContextFactory.createSecurityContext({
        authHeader,
        targetTenantId: dbkId,
        ipAddress: req.ip,
      });
      // Subscription tier is commercial authority, not a tenant-user setting.
      masterAuthority.assertMasterAuthority(
        context.principal,
        'CHANGE_SUBSCRIPTION_TIER',
        context.requestId,
      );

      const validTiers = ['FREE', 'FOUNDATION', 'GROWTH', 'PRO', 'ENTERPRISE'] as const;
      if (!validTiers.includes(tier)) {
        return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid subscription tier' } });
      }

      const dbk = await dbkRegistry.getDbk(context, dbkId);
      if (!dbk) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'DBK not found' } });
      }

      const updatedDbk = await dbkRegistry.changeSubscriptionTier(
        context,
        dbkId,
        tier,
        'Subscription tier changed through Master commercial authority',
      );
      entitlementEngine.setDbkSubscriptionTier(dbkId, tier);
      res.json({ status: 'SUCCESS', dbkId, currentTier: updatedDbk.subscriptionTier });
    } catch (err) {
      if (err instanceof KernelError) return res.status(err.statusCode).json(err.toJSON());
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Unable to change subscription tier' } });
    }
  });

  app.post('/api/test/phase2', async (req: Request, res: Response) => {
    const summary = await Phase2TestRunner.runAllTests();
    res.json({ status: 'SUCCESS', summary });
  });

  // -------------------------------------------------------------
  // PHASE 3: WORKFLOW ENGINE, EVENT BUS & BRIDGES ENDPOINTS
  // -------------------------------------------------------------
  app.post('/api/test/phase3', async (req: Request, res: Response) => {
    const summary = await Phase3TestRunner.runAllTests();
    res.json({ status: 'SUCCESS', summary });
  });

  // -------------------------------------------------------------
  // PHASE 4: PLATFORM CONTROL & DBK PROVISIONING ENDPOINTS
  // -------------------------------------------------------------
  app.post('/api/test/phase4', async (req: Request, res: Response) => {
    const summary = await runPhase4TestSuite();
    res.json({ status: 'SUCCESS', summary });
  });

  app.post('/api/test/dbk-provisioning', async (req: Request, res: Response) => {
    const summary = await runDbkProvisioningTestSuite();
    res.json({ status: 'SUCCESS', summary });
  });

  app.post('/api/test/multi-business', async (req: Request, res: Response) => {
    const summary = await runMultiBusinessTestSuite();
    res.json({ status: 'SUCCESS', summary });
  });

  app.post('/api/platform/provision', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const context = await securityContextFactory.createSecurityContext({
        authHeader,
        ipAddress: req.ip,
      });

      const result = await provisioningService.provisionDbk(context, req.body);
      res.json({ status: 'SUCCESS', result });
    } catch (err) {
      if (err instanceof KernelError) {
        res.status(err.statusCode).json(err.toJSON());
      } else {
        res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: (err as Error).message } });
      }
    }
  });

  // -------------------------------------------------------------
  // DBK LIFECYCLE CONTROL — TDBK MASTER AUTHORITY
  // -------------------------------------------------------------

  app.post('/api/platform/dbks/:dbkId/suspend', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const { dbkId } = req.params;
      const context = await securityContextFactory.createSecurityContext({
        authHeader,
        targetTenantId: dbkId,
        ipAddress: req.ip,
      });

      const reason = req.body?.reason || 'Suspension requested via platform API';
      const dbk = await dbkLifecycleManager.suspendDbk(context, dbkId, reason);

      res.json({ status: 'SUCCESS', dbk });
    } catch (err) {
      if (err instanceof KernelError) {
        res.status(err.statusCode).json(err.toJSON());
      } else {
        res.status(500).json({
          error: {
            code: 'INTERNAL_ERROR',
            message: (err as Error).message,
          },
        });
      }
    }
  });

  app.post('/api/platform/dbks/:dbkId/reactivate', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const { dbkId } = req.params;
      const context = await securityContextFactory.createSecurityContext({
        authHeader,
        targetTenantId: dbkId,
        ipAddress: req.ip,
      });

      const reason = req.body?.reason || 'Reactivation requested via platform API';
      const dbk = await dbkLifecycleManager.reactivateDbk(context, dbkId, reason);

      res.json({ status: 'SUCCESS', dbk });
    } catch (err) {
      if (err instanceof KernelError) {
        res.status(err.statusCode).json(err.toJSON());
      } else {
        res.status(500).json({
          error: {
            code: 'INTERNAL_ERROR',
            message: (err as Error).message,
          },
        });
      }
    }
  });

  app.post('/api/platform/dbks/:dbkId/archive', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const { dbkId } = req.params;
      const context = await securityContextFactory.createSecurityContext({
        authHeader,
        targetTenantId: dbkId,
        ipAddress: req.ip,
      });

      const reason = req.body?.reason || 'Archive requested via platform API';
      const dbk = await dbkLifecycleManager.archiveDbk(context, dbkId, reason);

      res.json({ status: 'SUCCESS', dbk });
    } catch (err) {
      if (err instanceof KernelError) {
        res.status(err.statusCode).json(err.toJSON());
      } else {
        res.status(500).json({
          error: {
            code: 'INTERNAL_ERROR',
            message: (err as Error).message,
          },
        });
      }
    }
  });

  app.post('/api/platform/dbks/:dbkId/restore', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const { dbkId } = req.params;
      const context = await securityContextFactory.createSecurityContext({
        authHeader,
        targetTenantId: dbkId,
        ipAddress: req.ip,
      });

      const reason = req.body?.reason || 'Restore requested via platform API';
      const dbk = await dbkLifecycleManager.restoreDbk(context, dbkId, reason);

      res.json({ status: 'SUCCESS', dbk });
    } catch (err) {
      if (err instanceof KernelError) {
        res.status(err.statusCode).json(err.toJSON());
      } else {
        res.status(500).json({
          error: {
            code: 'INTERNAL_ERROR',
            message: (err as Error).message,
          },
        });
      }
    }
  });

  app.get('/api/platform/dbks', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const context = await securityContextFactory.createSecurityContext({
        authHeader,
        ipAddress: req.ip,
      });

      const dbks = await dbkRegistry.listAllDbks(context);
      res.json({ status: 'SUCCESS', dbks });
    } catch (err) {
      if (err instanceof KernelError) {
        res.status(err.statusCode).json(err.toJSON());
      } else {
        res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: (err as Error).message } });
      }
    }
  });

  app.get('/api/platform/dbks/:dbkId/status', async (req: Request, res: Response) => {
    try {
      const { dbkId } = req.params;
      const context = await securityContextFactory.createSecurityContext({
        authHeader: req.headers.authorization,
        targetTenantId: dbkId,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });
      const dbk = await dbkRegistry.getDbk(context, dbkId);
      if (!dbk) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'DBK not found' } });
      const projection = await experienceProjection.getExperienceProjection(context, dbkId);
      return res.json({
        status: 'SUCCESS',
        dbkId,
        lifecycleStatus: dbk.status,
        provisioningStage: dbk.provisioningStage || dbk.metadata?.provisioningStage || null,
        shellReadiness: projection.status === 'ACTIVE' ? 'READY' : projection.status === 'SUSPENDED' ? 'SUSPENDED' : projection.status === 'ARCHIVED' ? 'ARCHIVED' : projection.status === 'PROVISIONING' ? 'BUILDING' : 'BLOCKED',
        workspaceVersion: dbk.workspaceVersion,
      });
    } catch (err) {
      if (err instanceof KernelError) return res.status(err.statusCode).json(err.toJSON());
      return res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Unable to read DBK status' } });
    }
  });

  app.get('/api/platform/projection/:dbkId', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const { dbkId } = req.params;
      const context = await securityContextFactory.createSecurityContext({
        authHeader,
        targetTenantId: dbkId,
        ipAddress: req.ip,
      });

      const projection = await experienceProjection.getExperienceProjection(context, dbkId);
      res.json({ status: 'SUCCESS', projection });
    } catch (err) {
      if (err instanceof KernelError) {
        res.status(err.statusCode).json(err.toJSON());
      } else {
        res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: (err as Error).message } });
      }
    }
  });

  // -------------------------------------------------------------
  // PHASE 5: EXPERIENCE LAYER & DYNAMIC VIEW RESOLVER ENDPOINTS
  // -------------------------------------------------------------
  app.post('/api/test/phase5', async (req: Request, res: Response) => {
    const summary = await runPhase5TestSuite();
    res.json({ status: 'SUCCESS', summary });
  });

  app.get('/api/experience/customization/:dbkId', async (req: Request, res: Response) => {
    try {
      const { dbkId } = req.params;
      const context = await securityContextFactory.createSecurityContext({
        authHeader: req.headers.authorization,
        targetTenantId: dbkId,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });
      const { experienceCustomizationService } = await import('./src/experience/customization/service');
      const customization = await experienceCustomizationService.get(context, dbkId);
      return res.json({ status: 'SUCCESS', customization });
    } catch (err) {
      if (err instanceof KernelError) return res.status(err.statusCode).json(err.toJSON());
      return res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Unable to load workspace customization.' } });
    }
  });

  app.put('/api/experience/customization/:dbkId', async (req: Request, res: Response) => {
    try {
      const { dbkId } = req.params;
      const context = await securityContextFactory.createSecurityContext({
        authHeader: req.headers.authorization,
        targetTenantId: dbkId,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });
      const { experienceCustomizationService } = await import('./src/experience/customization/service');
      const customization = await experienceCustomizationService.save(context, dbkId, req.body);
      return res.json({ status: 'SUCCESS', customization });
    } catch (err) {
      if (err instanceof KernelError) return res.status(err.statusCode).json(err.toJSON());
      const message = err instanceof Error ? err.message : 'Unable to save workspace customization.';
      const conflict = message.startsWith('CONFIGURATION_CONFLICT:');
      return res.status(conflict ? 409 : 500).json({
        error: { code: conflict ? 'CONFIGURATION_CONFLICT' : 'INTERNAL_ERROR', message },
      });
    }
  });

  app.get('/api/experience/resolve/:dbkId', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const { dbkId } = req.params;
      const targetBranchId = req.query.branchId as string;

      const context = await securityContextFactory.createSecurityContext({
        authHeader,
        targetTenantId: dbkId,
        targetBranchId,
        ipAddress: req.ip,
      });

      const resolved = await experienceResolver.resolveExperience(context, dbkId);
      res.json({ status: 'SUCCESS', resolved });
    } catch (err) {
      if (err instanceof KernelError) {
        res.status(err.statusCode).json(err.toJSON());
      } else {
        res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: (err as Error).message } });
      }
    }
  });

  app.post('/api/experience/command', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const { commandType, targetDbkId, payload } = req.body;
      const targetBranchId = (payload && payload.branchId) as string;

      const context = await securityContextFactory.createSecurityContext({
        authHeader,
        targetTenantId: targetDbkId,
        targetBranchId,
        ipAddress: req.ip,
      });

      const commandResponse = await experienceResolver.dispatchCommand(context, {
        commandType,
        targetDbkId,
        payload,
      });

      res.json({ status: 'SUCCESS', commandResponse });
    } catch (err) {
      if (err instanceof KernelError) {
        res.status(err.statusCode).json(err.toJSON());
      } else {
        res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: (err as Error).message } });
      }
    }
  });

  app.get('/api/experience/entities/:dbkId/:capabilityId', async (req: Request, res: Response) => {
    try {
      const { dbkId, capabilityId } = req.params;
      const authHeader = req.headers.authorization;
      const context = await securityContextFactory.createSecurityContext({
        authHeader,
        targetTenantId: dbkId,
        targetBranchId: req.query.branchId as string | undefined,
        ipAddress: req.ip,
      });
      await masterAuthority.assertTenantAuthority(
        context.principal,
        dbkId,
        'READ_ENTITY_RECORDS',
        context.requestId,
      );
      const requiredReadPermission: Record<string, string> = {
        stock_control: 'manage:stock',
        stock_movements: 'manage:stock',
        supplier_registry: 'manage:suppliers',
        sales_counter: 'execute:sales',
        retail_orders: 'execute:sales',
      };
      const branchScopedCapabilities = ['stock_control', 'stock_movements', 'supplier_registry', 'sales_counter', 'retail_orders', 'stock_reservations'];
      const effectiveBranchId = (req.query.branchId as string | undefined) || context.branchContext?.branchId;
      if (branchScopedCapabilities.includes(capabilityId) && !effectiveBranchId) {
        throw new KernelError('VALIDATION_ERROR', 'An active branch is required to read this retail record set.', 400, context.requestId);
      }
      if (capabilityId === 'stock_reservations') {
        throw new KernelError('AUTHORIZATION_ERROR', 'Stock reservation records are not directly accessible.', 403, context.requestId);
      }
      const requiredPermission = requiredReadPermission[capabilityId];
      if (requiredPermission && !context.principal.isMaster && !(context.principal.permissions || []).includes(requiredPermission)) {
        throw new KernelError('AUTHORIZATION_ERROR', `Missing ${requiredPermission} permission to read ${capabilityId} records.`, 403, context.requestId);
      }
      const records = await entityEngine.listPersistentRecords(
        context,
        dbkId,
        capabilityId,
        effectiveBranchId || (req.query.branchId as string | undefined),
      );
      const financialRoles = ['STORE_OWNER', 'SHOP_MANAGER', 'TENANT_ADMIN', 'BRANCH_MANAGER', 'OWNER_OPERATOR', 'FINANCE_VIEWER', 'DBK_ADMIN'];
      const canViewFinancials = context.principal.isMaster || (context.principal.roles || []).some((role) => financialRoles.includes(role));
      const responseRecords = capabilityId === 'sales_counter' && !canViewFinancials
        ? records.map((record) => {
            const attributes = record.attributes || {};
            const safeAttributes = Object.fromEntries(
              Object.entries(attributes).filter(([key]) => key !== 'totalCostKes' && key !== 'grossProfitKes'),
            );
            const safeItems = Array.isArray(attributes.items)
              ? attributes.items.map((item) => Object.fromEntries(
                  Object.entries(item as Record<string, unknown>).filter(([key]) =>
                    key !== 'unitCostKes' && key !== 'lineCostKes' && key !== 'grossProfitKes',
                  ),
                ))
              : attributes.items;
            return { ...record, attributes: { ...safeAttributes, items: safeItems } };
          })
        : records;
      res.json({ status: 'SUCCESS', records: responseRecords });
    } catch (err) {
      if (err instanceof KernelError) return res.status(err.statusCode).json(err.toJSON());
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Unable to read entity records' } });
    }
  });
  // -------------------------------------------------------------
  // RETAIL FINANCE — branch-scoped expense ledger
  // -------------------------------------------------------------
  app.get('/api/experience/finance/:dbkId/expenses', async (req: Request, res: Response) => {
    try {
      const { dbkId } = req.params;
      const context = await securityContextFactory.createSecurityContext({
        authHeader: req.headers.authorization,
        targetTenantId: dbkId,
        targetBranchId: req.query.branchId as string | undefined,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });
      const { retailExpenseService } = await import('./src/business/finance/retailExpenseService');
      const records = await retailExpenseService.list(context, dbkId);
      return res.json({ status: 'SUCCESS', records });
    } catch (err) {
      if (err instanceof KernelError) return res.status(err.statusCode).json(err.toJSON());
      return res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Unable to load branch expenses.' } });
    }
  });

  app.post('/api/experience/finance/:dbkId/expenses', async (req: Request, res: Response) => {
    try {
      const { dbkId } = req.params;
      const context = await securityContextFactory.createSecurityContext({
        authHeader: req.headers.authorization,
        targetTenantId: dbkId,
        targetBranchId: req.body?.branchId,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });
      const { retailExpenseService } = await import('./src/business/finance/retailExpenseService');
      const expense = await retailExpenseService.create(context, dbkId, req.body || {});
      return res.status(201).json({ status: 'SUCCESS', expense });
    } catch (err) {
      if (err instanceof KernelError) return res.status(err.statusCode).json(err.toJSON());
      return res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Unable to record branch expense.' } });
    }
  });

  // -------------------------------------------------------------
  // RETAIL CASHIER SHIFTS — branch-scoped till opening and close-out
  // -------------------------------------------------------------
  app.get('/api/experience/till/:dbkId/active', async (req: Request, res: Response) => {
    try {
      const { dbkId } = req.params;
      const context = await securityContextFactory.createSecurityContext({
        authHeader: req.headers.authorization,
        targetTenantId: dbkId,
        targetBranchId: req.query.branchId as string | undefined,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });
      const { cashierShiftService } = await import('./src/business/finance/cashierShiftService');
      const activeShift = await cashierShiftService.getActiveShift(context, dbkId);
      return res.json({ status: 'SUCCESS', activeShift });
    } catch (err) {
      if (err instanceof KernelError) return res.status(err.statusCode).json(err.toJSON());
      return res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Unable to load the active till shift.' } });
    }
  });

  app.post('/api/experience/till/:dbkId/open', async (req: Request, res: Response) => {
    try {
      const { dbkId } = req.params;
      const context = await securityContextFactory.createSecurityContext({
        authHeader: req.headers.authorization,
        targetTenantId: dbkId,
        targetBranchId: req.body?.branchId,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });
      const { cashierShiftService } = await import('./src/business/finance/cashierShiftService');
      const shift = await cashierShiftService.openShift(context, dbkId, req.body?.openingFloatKes);
      return res.status(201).json({ status: 'SUCCESS', shift });
    } catch (err) {
      if (err instanceof KernelError) return res.status(err.statusCode).json(err.toJSON());
      return res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Unable to open the till shift.' } });
    }
  });

  app.post('/api/experience/till/:dbkId/close', async (req: Request, res: Response) => {
    try {
      const { dbkId } = req.params;
      const context = await securityContextFactory.createSecurityContext({
        authHeader: req.headers.authorization,
        targetTenantId: dbkId,
        targetBranchId: req.body?.branchId,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });
      const { cashierShiftService } = await import('./src/business/finance/cashierShiftService');
      const result = await cashierShiftService.closeShift(context, dbkId, req.body || {});
      return res.json({ status: 'SUCCESS', reconciliation: result });
    } catch (err) {
      if (err instanceof KernelError) return res.status(err.statusCode).json(err.toJSON());
      return res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Unable to close the till shift.' } });
    }
  });

  app.get('/api/experience/pos/catalog/:dbkId', async (req: Request, res: Response) => {
    try {
      const { dbkId } = req.params;
      const authHeader = req.headers.authorization;
      const requestedBranchId = req.query.branchId as string | undefined;
      const context = await securityContextFactory.createSecurityContext({
        authHeader,
        targetTenantId: dbkId,
        targetBranchId: requestedBranchId,
        ipAddress: req.ip,
      });
      const branchId = requestedBranchId || context.branchContext?.branchId;
      if (!branchId) {
        throw new KernelError('VALIDATION_ERROR', 'An active branch is required to load the POS catalogue.', 400, context.requestId);
      }
      await masterAuthority.assertTenantAuthority(
        context.principal,
        dbkId,
        'READ_ENTITY_RECORDS',
        context.requestId,
      );
      if (!context.principal.isMaster && !(context.principal.permissions || []).includes('execute:sales')) {
        throw new KernelError('AUTHORIZATION_ERROR', 'POS catalogue access requires execute:sales permission.', 403, context.requestId);
      }
      const records = await entityEngine.listPersistentRecords(context, dbkId, 'stock_control', branchId);
      const posCatalog = records
        .filter((record) => record.status !== 'INACTIVE')
        .map((record) => {
          const attributes = record.attributes || {};
          return {
            id: record.id,
            entityType: record.entityType,
            primaryIdentifier: record.primaryIdentifier,
            secondaryIdentifier: record.secondaryIdentifier,
            branchId: record.branchId,
            status: record.status,
            createdAt: record.createdAt,
            updatedAt: record.updatedAt,
            attributes: {
              skuCode: attributes.skuCode ?? attributes.sku ?? record.primaryIdentifier,
              barcode: attributes.barcode ?? attributes.barcodeValue ?? null,
              itemName: attributes.itemName ?? attributes.productName ?? record.secondaryIdentifier ?? record.primaryIdentifier,
              unitOfMeasure: attributes.unitOfMeasure ?? null,
              quantityOnHand: attributes.quantityOnHand,
              unitPrice: attributes.unitPrice,
            },
          };
        });
      res.json({ status: 'SUCCESS', records: posCatalog });
    } catch (err) {
      if (err instanceof KernelError) return res.status(err.statusCode).json(err.toJSON());
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Unable to load POS catalogue' } });
    }
  });


  // -------------------------------------------------------------
  // PUBLIC RETAIL STOREFRONT — published catalogue and guest checkout
  // -------------------------------------------------------------
  const publicRetailAttempts = new Map<string, { count: number; resetAt: number }>();
  const getPublishedRetailStore = async (dbkId: string, requestedBranchId?: string) => {
    if (!/^[A-Za-z0-9_-]{3,120}$/.test(dbkId)) {
      throw new KernelError('VALIDATION_ERROR', 'Invalid store identifier.', 400);
    }
    const dbk = await dbkRegistryRepository.getDbk(dbkId);
    const storefront = (dbk?.metadata?.publicStorefront || {}) as Record<string, unknown>;
    if (!dbk || dbk.status !== 'ACTIVE' || dbk.blueprintId !== 'retail_v1' || storefront.enabled !== true) {
      throw new KernelError('NOT_FOUND', 'This store is not currently available online.', 404);
    }
    const branches = Array.isArray(dbk.branchTopology) ? dbk.branchTopology : [];
    const branchId = requestedBranchId || branches.find((branch) => branch.status === 'ACTIVE')?.branchId;
    if (!branchId || !branches.some((branch) => branch.branchId === branchId && branch.status === 'ACTIVE')) {
      throw new KernelError('NOT_FOUND', 'The selected store location is not available.', 404);
    }
    const branch = await branchRepository.getBranch(dbkId, branchId);
    if (!branch || branch.dbkId !== dbkId || branch.status !== 'ACTIVE') {
      throw new KernelError('NOT_FOUND', 'The selected store location is not available.', 404);
    }
    return { dbk, branch, storefront };
  };

  app.get('/api/public/retail/:dbkId', async (req: Request, res: Response) => {
    try {
      const { dbkId } = req.params;
      const { dbk, branch, storefront } = await getPublishedRetailStore(dbkId, req.query.branchId as string | undefined);
      const records = await firestoreClient.listCollection<any>(`/tenants/${dbkId}/entities/stock_control/records`);
      const products = records
        .filter((record) => record.branchId === branch.branchId && record.status === 'ACTIVE')
        .filter((record) => record.attributes?.publicVisible !== false && record.attributes?.onlineVisible !== false)
        .map((record) => {
          const attributes = record.attributes || {};
          const onHand = Number(attributes.quantityOnHand || 0);
          const reserved = Number(attributes.quantityReserved || 0);
          const unitPrice = Number(attributes.unitPrice);
          if (!Number.isFinite(unitPrice) || unitPrice < 0) return null;
          return {
            id: record.id,
            skuCode: String(attributes.skuCode || record.primaryIdentifier || ''),
            name: String(attributes.itemName || record.secondaryIdentifier || record.primaryIdentifier || 'Product'),
            description: String(attributes.description || ''),
            category: String(attributes.category || 'General'),
            unitOfMeasure: String(attributes.unitOfMeasure || 'unit'),
            unitPriceKes: unitPrice,
            imageUrl: typeof attributes.imageUrl === 'string' && /^https:\/\//i.test(attributes.imageUrl) ? attributes.imageUrl : null,
            inStock: Number.isSafeInteger(onHand) && Number.isSafeInteger(reserved) && onHand - reserved > 0,
          };
        })
        .filter(Boolean)
        .sort((a: any, b: any) => a.name.localeCompare(b.name));
      return res.json({
        status: 'SUCCESS',
        store: {
          dbkId,
          name: dbk.displayName || dbk.legalName,
          description: String(storefront.description || ''),
          phone: String(storefront.phone || ''),
          branchId: branch.branchId,
          branchName: branch.name,
          location: branch.location || null,
          pickupEnabled: storefront.pickupEnabled !== false,
          deliveryEnabled: storefront.deliveryEnabled !== false,
          deliveryNotice: String(storefront.deliveryNotice || 'Delivery availability is confirmed by the store after checkout.'),
        },
        products,
      });
    } catch (err) {
      if (err instanceof KernelError) return res.status(err.statusCode).json(err.toJSON());
      return res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Unable to load this store.' } });
    }
  });

  app.post('/api/public/retail/:dbkId/orders', async (req: Request, res: Response) => {
    try {
      const { dbkId } = req.params;
      const ip = req.ip || 'unknown';
      const now = Date.now();
      if (publicRetailAttempts.size > 5000) {
        for (const [key, value] of publicRetailAttempts) if (value.resetAt <= now) publicRetailAttempts.delete(key);
      }
      const limit = publicRetailAttempts.get(ip);
      if (limit && limit.resetAt > now && limit.count >= 8) {
        return res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Too many checkout attempts. Please wait a minute and try again.' } });
      }
      publicRetailAttempts.set(ip, !limit || limit.resetAt <= now ? { count: 1, resetAt: now + 60_000 } : { ...limit, count: limit.count + 1 });
      if (typeof req.body?.website === 'string' && req.body.website.trim()) {
        return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Checkout could not be processed.' } });
      }
      const branchId = typeof req.body?.branchId === 'string' ? req.body.branchId : undefined;
      const { dbk, branch, storefront } = await getPublishedRetailStore(dbkId, branchId);
      const fulfilmentType = req.body?.fulfilmentType;
      if (fulfilmentType === 'PICKUP' && storefront.pickupEnabled === false) {
        throw new KernelError('VALIDATION_ERROR', 'Customer collection is not currently available.', 409);
      }
      if (fulfilmentType === 'DELIVERY' && storefront.deliveryEnabled === false) {
        throw new KernelError('VALIDATION_ERROR', 'Delivery is not currently available.', 409);
      }
      const principalId = `public-shopper:${randomUUID()}`;
      const requestId = `public-order:${randomUUID()}`;
      const context: SecurityContext = {
        requestId,
        correlationId: requestId,
        timestamp: new Date().toISOString(),
        principal: {
          id: principalId,
          isMaster: false,
          tenantId: dbkId,
          branchId: null,
          roles: ['PUBLIC_SHOPPER'],
          permissions: ['execute:sales'],
          authTime: Math.floor(Date.now() / 1000),
          tokenSource: 'SESSION',
        },
        tenantContext: { tenantId: dbkId, name: dbk.displayName || dbk.legalName, blueprintId: dbk.blueprintId, status: 'ACTIVE' },
        branchContext: { branchId: branch.branchId, name: branch.name, isHeadquarters: branch.isHeadquarters, status: 'ACTIVE' },
        ipAddress: ip,
        userAgent: req.headers['user-agent'] || 'TDBK Public Storefront',
      };
      const { retailOrderService } = await import('./src/business/sales/retailOrderService');
      const suppliedIdempotencyKey = String(req.headers['idempotency-key'] || '');
      const idempotencyKey = /^[A-Za-z0-9_-]{16,120}$/.test(suppliedIdempotencyKey) ? suppliedIdempotencyKey : randomUUID().replace(/-/g, '');
      const result = await retailOrderService.createOnlineOrder(context, dbkId, {
        orderId: `web_${idempotencyKey}`,
        items: Array.isArray(req.body?.items) ? req.body.items.map((item: any) => ({
          inventoryRecordId: String(item?.inventoryRecordId || ''),
          quantity: Number(item?.quantity),
        })) : [],
        customerName: String(req.body?.customerName || ''),
        customerPhone: String(req.body?.customerPhone || ''),
        fulfilmentType,
        deliveryAddress: typeof req.body?.deliveryAddress === 'string' ? req.body.deliveryAddress : undefined,
        deliveryInstructions: typeof req.body?.deliveryInstructions === 'string' ? req.body.deliveryInstructions : undefined,
        notes: typeof req.body?.notes === 'string' ? req.body.notes : undefined,
      }, true);
      return res.status(201).json({ status: 'SUCCESS', order: result, storeName: dbk.displayName || dbk.legalName });
    } catch (err) {
      if (err instanceof KernelError) return res.status(err.statusCode).json(err.toJSON());
      return res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Checkout could not be completed. Please try again.' } });
    }
  });

  // Staff-controlled publication switch. Public access is denied unless explicitly enabled.
  app.get('/api/experience/storefront/:dbkId', async (req: Request, res: Response) => {
    try {
      const { dbkId } = req.params;
      const context = await securityContextFactory.createSecurityContext({
        authHeader: req.headers.authorization, targetTenantId: dbkId, ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });
      await masterAuthority.assertTenantAuthority(context.principal, dbkId, 'READ_STOREFRONT_SETTINGS', context.requestId);
      const allowedRoles = ['STORE_OWNER', 'SHOP_MANAGER', 'TENANT_ADMIN', 'DBK_ADMIN', 'OWNER_OPERATOR', 'BUSINESS_OWNER'];
      if (!context.principal.isMaster && !context.principal.roles.some((role) => allowedRoles.includes(role))) {
        throw new KernelError('AUTHORIZATION_ERROR', 'Only store management can change storefront publication.', 403, context.requestId);
      }
      const dbk = await dbkRegistry.getDbk(context, dbkId);
      if (!dbk || dbk.blueprintId !== 'retail_v1') throw new KernelError('NOT_FOUND', 'Retail store not found.', 404, context.requestId);
      const settings = (dbk.metadata?.publicStorefront || {}) as Record<string, unknown>;
      return res.json({ status: 'SUCCESS', settings: { enabled: settings.enabled === true, pickupEnabled: settings.pickupEnabled !== false, deliveryEnabled: settings.deliveryEnabled !== false, description: String(settings.description || ''), phone: String(settings.phone || ''), deliveryNotice: String(settings.deliveryNotice || '') } });
    } catch (err) {
      if (err instanceof KernelError) return res.status(err.statusCode).json(err.toJSON());
      return res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Unable to load storefront settings.' } });
    }
  });

  app.put('/api/experience/storefront/:dbkId', async (req: Request, res: Response) => {
    try {
      const { dbkId } = req.params;
      const context = await securityContextFactory.createSecurityContext({
        authHeader: req.headers.authorization, targetTenantId: dbkId, ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });
      await masterAuthority.assertTenantAuthority(context.principal, dbkId, 'UPDATE_STOREFRONT_SETTINGS', context.requestId);
      const allowedRoles = ['STORE_OWNER', 'SHOP_MANAGER', 'TENANT_ADMIN', 'DBK_ADMIN'];
      if (!context.principal.isMaster && !context.principal.roles.some((role) => allowedRoles.includes(role))) {
        throw new KernelError('AUTHORIZATION_ERROR', 'Only store management can change storefront publication.', 403, context.requestId);
      }
      if (typeof req.body?.enabled !== 'boolean') throw new KernelError('VALIDATION_ERROR', 'Storefront enabled must be true or false.', 400, context.requestId);
      const dbk = await dbkRegistry.getDbk(context, dbkId);
      if (!dbk || dbk.blueprintId !== 'retail_v1') throw new KernelError('NOT_FOUND', 'Retail store not found.', 404, context.requestId);
      const current = (dbk.metadata?.publicStorefront || {}) as Record<string, unknown>;
      const updated = {
        ...dbk,
        metadata: {
          ...(dbk.metadata || {}),
          publicStorefront: {
            ...current,
            enabled: req.body.enabled,
            pickupEnabled: req.body.pickupEnabled !== false,
            deliveryEnabled: req.body.deliveryEnabled !== false,
            description: typeof req.body.description === 'string' ? req.body.description.slice(0, 500) : current.description || '',
            phone: typeof req.body.phone === 'string' ? req.body.phone.slice(0, 30) : current.phone || '',
            deliveryNotice: typeof req.body.deliveryNotice === 'string' ? req.body.deliveryNotice.slice(0, 300) : current.deliveryNotice || '',
          },
        },
      };
      await dbkRegistry.saveDbk(context, updated);
      return res.json({ status: 'SUCCESS', settings: updated.metadata.publicStorefront });
    } catch (err) {
      if (err instanceof KernelError) return res.status(err.statusCode).json(err.toJSON());
      return res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Unable to update storefront settings.' } });
    }
  });

  // -------------------------------------------------------------
  // RETAIL ONLINE ORDERS — staff-authorized branch operations
  // -------------------------------------------------------------
  app.get('/api/experience/orders/:dbkId', async (req: Request, res: Response) => {
    try {
      const { dbkId } = req.params;
      const context = await securityContextFactory.createSecurityContext({
        authHeader: req.headers.authorization,
        targetTenantId: dbkId,
        targetBranchId: req.query.branchId as string | undefined,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });
      await masterAuthority.assertTenantAuthority(context.principal, dbkId, 'READ_ENTITY_RECORDS', context.requestId);
      if (!context.branchContext?.branchId) {
        throw new KernelError('VALIDATION_ERROR', 'An active branch is required to view online orders.', 400, context.requestId);
      }
      if (!context.principal.isMaster && !(context.principal.permissions || []).includes('execute:sales')) {
        throw new KernelError('AUTHORIZATION_ERROR', 'Online order access requires execute:sales permission.', 403, context.requestId);
      }
      const { retailOrderService } = await import('./src/business/sales/retailOrderService');
      await retailOrderService.expireStaleOrders(context, dbkId);
      const records = await entityEngine.listPersistentRecords(context, dbkId, 'retail_orders', context.branchContext.branchId);
      return res.json({ status: 'SUCCESS', records });
    } catch (err) {
      if (err instanceof KernelError) return res.status(err.statusCode).json(err.toJSON());
      return res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Unable to load online orders.' } });
    }
  });

  app.post('/api/experience/orders/:dbkId', async (req: Request, res: Response) => {
    try {
      const { dbkId } = req.params;
      const context = await securityContextFactory.createSecurityContext({
        authHeader: req.headers.authorization,
        targetTenantId: dbkId,
        targetBranchId: req.body?.branchId as string | undefined,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });
      const { retailOrderService } = await import('./src/business/sales/retailOrderService');
      const result = await retailOrderService.createOnlineOrder(context, dbkId, req.body);
      return res.status(201).json({ status: 'SUCCESS', order: result });
    } catch (err) {
      if (err instanceof KernelError) return res.status(err.statusCode).json(err.toJSON());
      return res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: err instanceof Error ? err.message : 'Unable to create online order.' } });
    }
  });

  app.post('/api/experience/orders/:dbkId/:orderId/cash-payment', async (req: Request, res: Response) => {
    try {
      const { dbkId, orderId } = req.params;
      const context = await securityContextFactory.createSecurityContext({
        authHeader: req.headers.authorization,
        targetTenantId: dbkId,
        targetBranchId: req.body?.branchId as string | undefined,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });
      const { retailOrderService } = await import('./src/business/sales/retailOrderService');
      const result = await retailOrderService.recordCashPayment(context, dbkId, orderId);
      return res.json({ status: 'SUCCESS', payment: result });
    } catch (err) {
      if (err instanceof KernelError) return res.status(err.statusCode).json(err.toJSON());
      return res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: err instanceof Error ? err.message : 'Unable to record order payment.' } });
    }
  });

  app.patch('/api/experience/orders/:dbkId/:orderId/status', async (req: Request, res: Response) => {
    try {
      const { dbkId, orderId } = req.params;
      const context = await securityContextFactory.createSecurityContext({
        authHeader: req.headers.authorization,
        targetTenantId: dbkId,
        targetBranchId: req.body?.branchId as string | undefined,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });
      const { retailOrderService } = await import('./src/business/sales/retailOrderService');
      const result = await retailOrderService.transitionOrder(context, dbkId, orderId, req.body?.status);
      return res.json({ status: 'SUCCESS', order: result });
    } catch (err) {
      if (err instanceof KernelError) return res.status(err.statusCode).json(err.toJSON());
      return res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: err instanceof Error ? err.message : 'Unable to update online order.' } });
    }
  });

  // -------------------------------------------------------------
  // ROLE-BASED COHERENCE ENGINE (RBCE) ENDPOINTS
  // CORE: ONE BUSINESS. ONE SHARED REALITY. DIFFERENT ROLES. DIFFERENT EXPERIENCES.
  // -------------------------------------------------------------
  app.post('/api/test/coherence', async (req: Request, res: Response) => {
    const summary = await runCoherenceTestSuite();
    res.json({ status: 'SUCCESS', summary });
  });

  app.get('/api/coherence/resolve/:dbkId', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const { dbkId } = req.params;
      const targetSpaceId = req.query.spaceId as string | undefined;
      const activeRoleOverride = req.query.roleOverride as string | undefined;

      const context = await securityContextFactory.createSecurityContext({
        authHeader,
        targetTenantId: dbkId,
        ipAddress: req.ip,
      });

      const resolution = await roleBasedCoherenceEngine.resolveCoherentExperience(context, dbkId, {
        targetSpaceId,
        activeRoleOverride,
      });

      res.json({ status: 'SUCCESS', resolution });
    } catch (err) {
      if (err instanceof KernelError) {
        res.status(err.statusCode).json(err.toJSON());
      } else {
        res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: (err as Error).message } });
      }
    }
  });

  app.get('/api/coherence/spaces/:dbkId', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const { dbkId } = req.params;

      const context = await securityContextFactory.createSecurityContext({
        authHeader,
        targetTenantId: dbkId,
        ipAddress: req.ip,
      });

      const spaces = await roleBasedCoherenceEngine.getPersistentUserSpaces(context.principal.id, dbkId);
      res.json({ status: 'SUCCESS', spaces });
    } catch (err) {
      if (err instanceof KernelError) {
        res.status(err.statusCode).json(err.toJSON());
      } else {
        res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: (err as Error).message } });
      }
    }
  });

  app.post('/api/coherence/contribute', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const { tenantId, spaceId, contributionType, data, roleTitle } = req.body;

      const context = await securityContextFactory.createSecurityContext({
        authHeader,
        targetTenantId: tenantId,
        ipAddress: req.ip,
      });

      const outcome = await contributionDispatcher.dispatchContribution(
        context,
        {
          contributionType,
          tenantId,
          spaceId,
          data,
        },
        roleTitle
      );

      res.json({ status: 'SUCCESS', outcome });
    } catch (err) {
      if (err instanceof KernelError) {
        res.status(err.statusCode).json(err.toJSON());
      } else {
        res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: (err as Error).message } });
      }
    }
  });

  app.post('/api/coherence/requests', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const { tenantId, spaceId, capabilityId, capabilityName, justification } = req.body;

      const context = await securityContextFactory.createSecurityContext({
        authHeader,
        targetTenantId: tenantId,
        ipAddress: req.ip,
      });

      const request = await capabilityAccessStore.createPersistentRequest(context, {
        tenantId,
        spaceId,
        requesterId: context.principal.id,
        requesterName: context.principal.id,
        requesterRole: context.principal.roles[0] || 'STAFF',
        capabilityId,
        capabilityName,
        justification,
      });

      res.json({ status: 'SUCCESS', request });
    } catch (err) {
      if (err instanceof KernelError) {
        res.status(err.statusCode).json(err.toJSON());
      } else {
        res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: (err as Error).message } });
      }
    }
  });

  app.post('/api/coherence/requests/:requestId/approve', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const { requestId } = req.params;
      const { reviewNotes, tenantId } = req.body;

      const context = await securityContextFactory.createSecurityContext({
        authHeader,
        ipAddress: req.ip,
      });

      if (!tenantId) return res.status(400).json({ error: { code: 'TENANT_REQUIRED', message: 'tenantId is required' } });
      const approved = await capabilityAccessStore.approvePersistentRequest(context, requestId, tenantId, context.principal.id, reviewNotes);
      res.json({ status: 'SUCCESS', request: approved });
    } catch (err) {
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: (err as Error).message } });
    }
  });

  app.post('/api/coherence/requests/:requestId/reject', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const { requestId } = req.params;
      const { reason, tenantId } = req.body;

      const context = await securityContextFactory.createSecurityContext({
        authHeader,
        ipAddress: req.ip,
      });

      if (!tenantId) return res.status(400).json({ error: { code: 'TENANT_REQUIRED', message: 'tenantId is required' } });
      const rejected = await capabilityAccessStore.rejectPersistentRequest(context, requestId, tenantId, context.principal.id, reason);
      res.json({ status: 'SUCCESS', request: rejected });
    } catch (err) {
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: (err as Error).message } });
    }
  });

  app.get('/api/coherence/display/:spaceId/:surfaceType', async (req: Request, res: Response) => {
    try {
      const { spaceId, surfaceType } = req.params;
      const tenantId = req.query.tenantId as string | undefined;
      const { title, sourceEvent, message, details } = req.query;

      if (!tenantId) {
        return res.status(400).json({ error: { code: 'TENANT_REQUIRED', message: 'tenantId is required' } });
      }

      const context = await securityContextFactory.createSecurityContext({
        authHeader: req.headers.authorization,
        targetTenantId: tenantId,
        ipAddress: req.ip,
      });

      tenantIsolation.assertTenantIsolation(
        context.principal,
        tenantId,
        'RENDER_SPACE_DISPLAY',
        context.requestId,
      );

      if (!masterAuthority.isMasterAdmin(context.principal)) {
        const memberships = await roleBasedCoherenceEngine.getPersistentUserSpaces(context.principal.id, tenantId);
        const hasSpaceAccess = memberships.some((item) => item.space.spaceId === spaceId);
        if (!hasSpaceAccess) {
          throw new AuthorizationError(
            'User is not authorized to render the requested display space',
            context.requestId,
          );
        }
      }

      const rendered = multiSurfaceRenderer.renderToSurface(surfaceType as SurfaceType, spaceId, {
        title: (title as string) || 'Digital Screen Notice',
        sourceEvent: (sourceEvent as string) || 'display.broadcast.v1',
        primaryMessage: (message as string) || 'Active Business Operation Nominal',
        secondaryDetails: details as string | undefined,
      });

      res.json({ status: 'SUCCESS', rendered });
    } catch (err) {
      if (err instanceof KernelError) return res.status(err.statusCode).json(err.toJSON());
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Unable to render display' } });
    }
  });

  // -------------------------------------------------------------
  // PHASE 6: ADVANCED DOCUMENT INGESTION & AI BOUNDARY ENDPOINTS
  // -------------------------------------------------------------
  app.post('/api/test/phase6', async (req: Request, res: Response) => {
    const summary = await runPhase6TestSuite();
    res.json({ status: 'SUCCESS', summary });
  });

  app.post('/api/documents/upload', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const { tenantId, branchId, fileName, mimeType, fileBufferBase64, textContent, source } = req.body;

      const context = await securityContextFactory.createSecurityContext({
        authHeader,
        targetTenantId: tenantId,
        targetBranchId: branchId,
        ipAddress: req.ip,
      });

      const doc = await documentIngestionService.ingestDocument(context, {
        tenantId,
        branchId,
        fileName,
        mimeType,
        fileBufferBase64,
        textContent,
        source,
      });

      res.json({ status: 'SUCCESS', document: doc });
    } catch (err) {
      if (err instanceof KernelError) {
        res.status(err.statusCode).json(err.toJSON());
      } else {
        res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: (err as Error).message } });
      }
    }
  });

  app.get('/api/documents/:dbkId', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const { dbkId } = req.params;
      const branchId = req.query.branchId as string;

      const context = await securityContextFactory.createSecurityContext({
        authHeader,
        targetTenantId: dbkId,
        targetBranchId: branchId,
        ipAddress: req.ip,
      });

      const docs = await documentStore.listPersistentDocuments(context, dbkId, branchId);
      res.json({ status: 'SUCCESS', documents: docs });
    } catch (err) {
      if (err instanceof KernelError) {
        res.status(err.statusCode).json(err.toJSON());
      } else {
        res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: (err as Error).message } });
      }
    }
  });

  app.get('/api/documents/:dbkId/:documentId', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const { dbkId, documentId } = req.params;

      const context = await securityContextFactory.createSecurityContext({
        authHeader,
        targetTenantId: dbkId,
        ipAddress: req.ip,
      });

      const doc = await documentStore.getPersistentDocument(context, dbkId, documentId);
      if (!doc) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Document not found' } });
      }
      res.json({ status: 'SUCCESS', document: doc });
    } catch (err) {
      if (err instanceof KernelError) {
        res.status(err.statusCode).json(err.toJSON());
      } else {
        res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: (err as Error).message } });
      }
    }
  });

  app.post('/api/documents/:dbkId/:documentId/process', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const { dbkId, documentId } = req.params;

      const context = await securityContextFactory.createSecurityContext({
        authHeader,
        targetTenantId: dbkId,
        ipAddress: req.ip,
      });

      const doc = await documentStore.getPersistentDocument(context, dbkId, documentId);
      if (!doc) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Document not found' } });
      }

      // Transition to PROCESSING
      await documentLifecycleManager.transitionPersistentStatus(context, dbkId, documentId, 'PROCESSING');

      const raw = (await documentStore.getRawContent(context, doc)) || doc.contentSnippet || '';
      const classification = documentClassifier.classifyDocument(raw, doc.fileName);
      const extraction = documentExtractor.extractStructuredData(raw, classification.type);

      const targetStatus = extraction.requiresReview ? 'REVIEW_REQUIRED' : 'EXTRACTED';

      const updated = await documentLifecycleManager.recordPersistentProcessingSnapshot(context, dbkId, documentId, {
        provider: 'tdbk-hybrid-engine',
        model: 'gemini-2.5-flash',
        classification,
        extractedFields: extraction.extractedFields,
        confidenceAverage: extraction.confidenceAverage,
        durationMs: 120,
        status: targetStatus,
        notes: extraction.requiresReview ? 'Low confidence flags detected, human review queued' : 'Extraction complete',
      });

      // Auto-generate proposal if review is ready
      if (classification.type === 'invoice') {
        const amt = extraction.extractedFields.totalAmount?.value || 0;
        const ref = extraction.extractedFields.referenceNumber?.value || 'INV-TEMP';
        await aiCommandBoundary.createPersistentProposal(context, {
          tenantId: dbkId,
          branchId: doc.branchId,
          documentId,
          proposalType: 'PROPOSE_CREATE_INVOICE',
          suggestedPayload: { invoiceNumber: ref, amount: amt, branchId: doc.branchId },
          confidence: extraction.confidenceAverage,
          summary: `Register invoice ${ref} for KES ${amt}`,
        });
      }

      res.json({ status: 'SUCCESS', document: updated, extraction });
    } catch (err) {
      if (err instanceof KernelError) {
        res.status(err.statusCode).json(err.toJSON());
      } else {
        res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: (err as Error).message } });
      }
    }
  });

  app.delete('/api/documents/:dbkId/:documentId', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const { dbkId, documentId } = req.params;
      const reason = (req.body && req.body.reason) || 'Manual deletion request';

      const context = await securityContextFactory.createSecurityContext({
        authHeader,
        targetTenantId: dbkId,
        ipAddress: req.ip,
      });

      await documentStore.deletePersistentDocument(context, dbkId, documentId, reason);
      res.json({ status: 'SUCCESS', message: 'Document removed or archived per policy' });
    } catch (err) {
      if (err instanceof KernelError) {
        res.status(err.statusCode).json(err.toJSON());
      } else {
        res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: (err as Error).message } });
      }
    }
  });

  app.get('/api/ai/proposals/:dbkId', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const { dbkId } = req.params;
      const status = req.query.status as any;
      const branchId = req.query.branchId as string | undefined;

      const context = await securityContextFactory.createSecurityContext({
        authHeader,
        targetTenantId: dbkId,
        ipAddress: req.ip,
      });

      const proposals = await aiCommandBoundary.listPersistentProposals(context, dbkId, status, branchId);
      res.json({ status: 'SUCCESS', proposals });
    } catch (err) {
      if (err instanceof KernelError) {
        res.status(err.statusCode).json(err.toJSON());
      } else {
        res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: (err as Error).message } });
      }
    }
  });

  app.post('/api/ai/proposals/:dbkId/:proposalId/approve', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const { dbkId, proposalId } = req.params;
      const { adjustedPayload } = req.body;

      const context = await securityContextFactory.createSecurityContext({
        authHeader,
        targetTenantId: dbkId,
        ipAddress: req.ip,
      });

      const result = await aiCommandBoundary.approveProposal(context, dbkId, proposalId, adjustedPayload);
      res.json({ status: 'SUCCESS', ...result });
    } catch (err) {
      if (err instanceof KernelError) {
        res.status(err.statusCode).json(err.toJSON());
      } else {
        res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: (err as Error).message } });
      }
    }
  });

  app.post('/api/ai/proposals/:dbkId/:proposalId/reject', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const { dbkId, proposalId } = req.params;
      const { reason } = req.body;

      const context = await securityContextFactory.createSecurityContext({
        authHeader,
        targetTenantId: dbkId,
        ipAddress: req.ip,
      });

      const result = await aiCommandBoundary.rejectProposal(context, dbkId, proposalId, reason || 'Rejected by reviewer');
      res.json({ status: 'SUCCESS', proposal: result });
    } catch (err) {
      if (err instanceof KernelError) {
        res.status(err.statusCode).json(err.toJSON());
      } else {
        res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: (err as Error).message } });
      }
    }
  });

  app.get('/api/ai/conversation/:dbkId', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const { dbkId } = req.params;
      const branchId = (req.query.branchId as string) || 'HQ';

      const context = await securityContextFactory.createSecurityContext({
        authHeader,
        targetTenantId: dbkId,
        targetBranchId: branchId,
        ipAddress: req.ip,
      });

      const conv = await aiMemoryManager.getPersistentConversation(context, dbkId, branchId);
      res.json({ status: 'SUCCESS', conversation: conv });
    } catch (err) {
      if (err instanceof KernelError) {
        res.status(err.statusCode).json(err.toJSON());
      } else {
        res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: (err as Error).message } });
      }
    }
  });

  app.post('/api/ai/conversation/:dbkId', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const { dbkId } = req.params;
      const { message, branchId } = req.body;

      const context = await securityContextFactory.createSecurityContext({
        authHeader,
        targetTenantId: dbkId,
        targetBranchId: branchId,
        ipAddress: req.ip,
      });

      // 1. Sanitize user prompt for prompt injection
      const sanitized = aiSecurityGuard.sanitizeInput(context, message, 'PROMPT');

      // 2. Add user message to conversation
      await aiMemoryManager.addPersistentMessage(context, dbkId, branchId || 'HQ', `conv_${context.principal.id}_${branchId || 'HQ'}`, {
        sender: 'USER',
        text: message,
        untrustedWarning: sanitized.isFlagged,
      });

      // 3. Assemble tenant context
      const tenantContext = aiMemoryManager.assembleTenantContext(context, dbkId, branchId || 'HQ');

      // 4. Generate AI response
      const aiResponse = await aiProvider.generateText({
        tenantId: dbkId,
        branchId: branchId || 'HQ',
        principalId: context.principal.id,
        task: 'ASSISTANT_QUERY',
        prompt: sanitized.sanitizedPrompt,
        untrustedDocumentContent: tenantContext.contextPrompt,
        correlationId: context.correlationId,
      });

      // 5. Add AI assistant message
      const assistantMsg = await aiMemoryManager.addPersistentMessage(context, dbkId, branchId || 'HQ', `conv_${context.principal.id}_${branchId || 'HQ'}`, {
        sender: 'AI_ASSISTANT',
        text: aiResponse.data || 'I am your TDBK Assistant. How can I help you today?',
      });

      res.json({ status: 'SUCCESS', message: assistantMsg, isFlagged: sanitized.isFlagged });
    } catch (err) {
      if (err instanceof KernelError) {
        res.status(err.statusCode).json(err.toJSON());
      } else {
        res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: (err as Error).message } });
      }
    }
  });

  // -------------------------------------------------------------
  // PWA MANIFEST — workspace-aware install target
  // -------------------------------------------------------------
  app.get('/manifest.webmanifest', (req: Request, res: Response) => {
    const dbkId = typeof req.query.dbk === 'string' ? req.query.dbk.trim() : '';
    const startUrl = dbkId ? `/?dbk=${encodeURIComponent(dbkId)}` : '/';
    res.type('application/manifest+json').json({
      name: dbkId ? 'TDBK — Business Workspace' : 'TDBK — Digital Business Space',
      short_name: 'TDBK',
      description: 'Your provisioned TDBK business workspace.',
      start_url: startUrl,
      scope: '/',
      display: 'standalone',
      background_color: '#FBFBF9',
      theme_color: '#111111',
      icons: [
        { src: '/pwa-icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' },
      ],
    });
  });

  // -------------------------------------------------------------
  // VITE DEV / PRODUCTION MIDDLEWARE
  // -------------------------------------------------------------
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', async (req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[TDBK_V2_KERNEL] Express Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();

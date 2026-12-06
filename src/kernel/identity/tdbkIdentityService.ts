/**
 * TDBK V2 — AUTHORITATIVE TDBK IDENTITY SERVICE
 * Architectural Layer: LAYER 1 — KERNEL / IDENTITY
 * Governs role assignments, privilege boundaries, and owner promotions.
 */

import {
  TdbkIdentityRecord,
  TdbkIdentityClaims,
  ProvisionIdentityRequest,
  AssignRoleRequest,
  PromoteOwnerRequest,
  RevokeRoleRequest,
} from './types';
import { SecurityContext } from '../types';
import { masterAuthority } from '../master/masterAuthority';
import { auditLogger } from '../audit/auditLogger';
import { AuthorizationError, KernelError } from '../errors/kernelErrors';
import { firebaseIdentityManager } from './firebaseIdentityManager';
import { tdbkIdentityRepository } from '../../persistence/firestore/repositories/tdbkIdentityRepository';

const ROLE_DEFAULT_PERMISSIONS: Record<string, string[]> = {
  TDBK_MASTER_ADMIN: ['*'],
  BUSINESS_OWNER: ['PORTFOLIO_READ', 'PORTFOLIO_WRITE', 'DBK_PROVISION', 'DBK_MANAGE', 'FINANCE_READ', 'REPORTS_VIEW'],
      BRANCH_MANAGER: ['BRANCH_OPERATE', 'STAFF_VIEW', 'INVENTORY_MANAGE', 'ORDERS_PROCESS', 'REPORTS_VIEW'],
      STAFF: ['POS_OPERATE', 'ORDERS_CREATE', 'INVENTORY_VIEW'],
      AUDITOR: ['REPORTS_VIEW', 'AUDIT_VIEW', 'TRANSACTIONS_VIEW'],
      INTEGRATION_AGENT: ['API_INGRESS', 'WEBHOOK_PROCESS'],
      TENANT_ADMIN: ['TENANT_ADMIN', 'STAFF_MANAGE', 'BRANCH_MANAGE', 'REPORTS_VIEW'],
      OWNER_OPERATOR: ['TENANT_ADMIN', 'STAFF_MANAGE', 'BRANCH_MANAGE', 'FINANCE_OPERATE', 'REPORTS_VIEW'],
      SCHOOL_PRINCIPAL: ['attendance:write', 'finance:receive', 'display:manage', 'REPORTS_VIEW', 'read:students', 'write:students', 'manage:school_fees', 'manage:mpesa', 'manage:grades', 'write:interactive_canvas'],
      TEACHER: ['attendance:write', 'read:students', 'write:students', 'manage:grades', 'write:interactive_canvas'],
      BURSAR: ['finance:receive', 'REPORTS_VIEW', 'manage:school_fees', 'manage:mpesa'],
      FINANCE_VIEWER: ['REPORTS_VIEW', 'TRANSACTIONS_VIEW', 'read:financial_reports'],
      CASHIER: ['pos:checkout', 'execute:pos', 'execute:sales'],
      STORE_OWNER: ['pos:checkout', 'execute:pos', 'execute:sales', 'INVENTORY_MANAGE', 'REPORTS_VIEW', 'read:inventory', 'write:inventory', 'manage:stock'],
      SHOP_MANAGER: ['pos:checkout', 'execute:pos', 'execute:sales', 'INVENTORY_MANAGE', 'REPORTS_VIEW', 'read:inventory', 'write:inventory', 'manage:stock'],
      CLINICIAN: ['clinical:triage', 'manage:triage', 'manage:patients', 'manage:consultations'],
      MEDICAL_DIRECTOR: ['clinical:triage', 'display:manage', 'REPORTS_VIEW', 'manage:triage', 'manage:patients', 'manage:consultations', 'manage:display'],
};

const PROTECTED_TENANT_ROLES = new Set([
  'TDBK_MASTER_ADMIN',
  'SYSTEM_ADMIN',
  'BUSINESS_OWNER',
  'OWNER_OPERATOR',
  'TENANT_ADMIN',
]);

function permissionsForRoles(roles: string[]): string[] {
  return Array.from(new Set(roles.flatMap((role) => ROLE_DEFAULT_PERMISSIONS[role] || [])));
}

export class TdbkIdentityService {
  private static instance: TdbkIdentityService;

  private constructor() {}

  public static getInstance(): TdbkIdentityService {
    if (!TdbkIdentityService.instance) {
      TdbkIdentityService.instance = new TdbkIdentityService();
    }
    return TdbkIdentityService.instance;
  }

  /**
   * Authoritatively provisions a new TDBK Identity with assigned roles & permissions.
   * Gated by Master or Business Owner authority.
   */
  public async provisionTdbkIdentity(
    context: SecurityContext,
    request: ProvisionIdentityRequest
  ): Promise<TdbkIdentityRecord> {
    const { principal, requestId } = context;

    // Privilege Escalation Guard: Only TDBK_MASTER_ADMIN can assign isMaster or TDBK_MASTER_ADMIN role
    const isRequestingMaster = request.isMaster || (request.roles && request.roles.includes('TDBK_MASTER_ADMIN'));
    if (isRequestingMaster && !masterAuthority.isMasterAdmin(principal)) {
      auditLogger.logEvent(
        'AUTHORIZATION_DENIED',
        principal.id,
        'IDENTITY_PROVISION_UNAUTHORIZED_MASTER_ESCALATION',
        `user:${request.uid}`,
        'DENIED',
        {
          tenantId: request.tenantId || null,
          requestId,
          details: { reason: 'Non-master actor attempted to provision TDBK_MASTER_ADMIN identity' },
        }
      );
      throw new AuthorizationError('Security Violation: Only TDBK MASTER ADMIN can grant master administrative authority', requestId);
    }

    // Privilege Escalation Guard: Only TDBK_MASTER_ADMIN can provision BUSINESS_OWNER role
    if (request.roles && request.roles.includes('BUSINESS_OWNER') && !masterAuthority.isMasterAdmin(principal)) {
      auditLogger.logEvent(
        'AUTHORIZATION_DENIED',
        principal.id,
        'IDENTITY_PROVISION_UNAUTHORIZED_OWNER_ESCALATION',
        `user:${request.uid}`,
        'DENIED',
        {
          tenantId: request.tenantId || null,
          requestId,
          details: { reason: 'Non-master actor attempted to provision BUSINESS_OWNER identity' },
        }
      );
      throw new AuthorizationError('Security Violation: Only TDBK MASTER ADMIN can provision BUSINESS_OWNER identity', requestId);
    }

    const isMaster = masterAuthority.isMasterAdmin(principal);
    const isBusinessOwner = masterAuthority.isBusinessOwner(principal);
    const roles = request.roles || [];
    const requestedPermissions = request.permissions || [];

    if (request.isMaster && !roles.includes('TDBK_MASTER_ADMIN')) {
      throw new AuthorizationError('Security Violation: isMaster identities must carry the canonical TDBK_MASTER_ADMIN role', requestId);
    }
    if (!isMaster && roles.some((role) => !Object.prototype.hasOwnProperty.call(ROLE_DEFAULT_PERMISSIONS, role))) {
      throw new AuthorizationError('Security Violation: Unsupported tenant role requested during identity provisioning', requestId);
    }
    if (!isMaster && requestedPermissions.includes('*')) {
      throw new AuthorizationError('Security Violation: Wildcard permissions may only be granted by TDBK MASTER ADMIN', requestId);
    }
    if (!isMaster && roles.some((role) => PROTECTED_TENANT_ROLES.has(role)) && !isBusinessOwner) {
      throw new AuthorizationError('Security Violation: Only a portfolio Business Owner or TDBK MASTER ADMIN may provision privileged tenant roles', requestId);
    }
    if (!isMaster && requestedPermissions.some((permission) => !roles.some((role) => (ROLE_DEFAULT_PERMISSIONS[role] || []).includes(permission)))) {
      throw new AuthorizationError('Security Violation: Requested permissions exceed the assigned role permission set', requestId);
    }

    // Tenant membership alone is not identity-administration authority.
    if (request.tenantId) {
      await masterAuthority.assertTenantAuthority(context, request.tenantId, 'PROVISION_TDBK_IDENTITY', requestId);
      if (!isMaster && !isBusinessOwner && !principal.permissions?.includes('STAFF_MANAGE')) {
        throw new AuthorizationError('Security Violation: STAFF_MANAGE permission is required to provision tenant identities', requestId);
      }
    } else if (!isMaster) {
      throw new AuthorizationError('Security Violation: Global identity provisioning requires TDBK MASTER ADMIN authority', requestId);
    }

    const existing = await tdbkIdentityRepository.getIdentity(request.uid);
    if (existing?.tenantId && existing.tenantId !== (request.tenantId ?? null) && !isMaster) {
      throw new AuthorizationError('Security Violation: Cross-tenant identity reassignment requires TDBK MASTER ADMIN authority', requestId);
    }
    if (existing && (existing.isMaster || existing.roles.includes('TDBK_MASTER_ADMIN') || existing.roles.includes('BUSINESS_OWNER')) && !isMaster) {
      throw new AuthorizationError('Security Violation: Protected identity cannot be overwritten by a tenant administrator', requestId);
    }
    if (existing && !isMaster) {
      throw new AuthorizationError('Security Violation: Identity already exists; use the dedicated role-assignment operation instead of reprovisioning it', requestId);
    }

    const now = new Date().toISOString();
    const permissions = isMaster
      ? (requestedPermissions.length > 0 ? requestedPermissions : (roles.includes('TDBK_MASTER_ADMIN') ? ['*'] : []))
      : Array.from(new Set([...permissionsForRoles(roles), ...requestedPermissions]));

    // Default permissions based on roles if none provided
    if (roles.includes('BUSINESS_OWNER') && permissions.length === 0) {
      permissions.push('PORTFOLIO_READ', 'PORTFOLIO_WRITE', 'DBK_PROVISION', 'DBK_MANAGE', 'FINANCE_READ', 'REPORTS_VIEW');
    }

    const record: TdbkIdentityRecord = {
      uid: request.uid,
      email: request.email,
      displayName: request.displayName,
      roles,
      permissions,
      tenantId: request.tenantId ?? null,
      branchId: request.branchId ?? null,
      isMaster: Boolean(request.isMaster || roles.includes('TDBK_MASTER_ADMIN')),
      disabled: false,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
      assignedBy: principal.id,
    };

    // 1. Sync claims to Firebase Auth
    const claims: TdbkIdentityClaims = {
      roles: record.roles,
      permissions: record.permissions,
      tenantId: record.tenantId,
      branchId: record.branchId,
      isMaster: record.isMaster,
      metadata: {
        displayName: record.displayName,
        email: record.email,
        assignedAt: now,
        assignedBy: principal.id,
      },
    };
    await firebaseIdentityManager.setTdbkClaims(request.uid, claims);

    // 2. Persist to Firestore
    await tdbkIdentityRepository.saveIdentity(request.uid, record);

    // 3. Audit Log
    auditLogger.logEvent(
      'SECURITY_CONFIGURATION_CHANGE',
      principal.id,
      'TDBK_IDENTITY_PROVISIONED',
      `user:${request.uid}`,
      'ALLOWED',
      {
        tenantId: record.tenantId,
        branchId: record.branchId,
        requestId,
        details: {
          roles: record.roles,
          permissions: record.permissions,
          isMaster: record.isMaster,
        },
      }
    );

    return record;
  }

  /**
   * Bootstrap PRODUCTION Master Admin identity.
   * Can be called only once in production.
   */
  public async bootstrapProductionMaster(
    context: SecurityContext
  ): Promise<TdbkIdentityRecord> {
    const { principal, requestId } = context;

    if (process.env.NODE_ENV !== 'production') {
      throw new AuthorizationError('Bootstrap forbidden: Not a production environment', requestId);
    }

    const bootstrapUid = process.env.TDBK_BOOTSTRAP_MASTER_UID;
    if (!bootstrapUid) {
      throw new KernelError('INTERNAL_ERROR', 'Bootstrap configuration missing: TDBK_BOOTSTRAP_MASTER_UID', 500, requestId);
    }

    if (principal.id !== bootstrapUid) {
      auditLogger.logEvent('AUTHORIZATION_DENIED', principal.id, 'BOOTSTRAP_MASTER_DENIED', 'master:platform', 'DENIED', { requestId });
      throw new AuthorizationError('Security Violation: Unauthorized bootstrap attempt', requestId);
    }

    return await tdbkIdentityRepository.runTransaction(async (tx) => {
      // 1. Verify master not already consumed using tx.get
      const lockDoc = await tx.get<any>('/tenants/system/config/bootstrap');
      if (lockDoc) {
        throw new AuthorizationError('Security Violation: Master bootstrap already consumed', requestId);
      }
      
      // Mark as consumed
      await tx.set('/tenants/system/config/bootstrap', { consumedAt: new Date().toISOString(), masterUid: bootstrapUid, requestId });

      // 2. Verify identity exists in Firebase Auth
      const userRecord = await firebaseIdentityManager.getUserByUid(bootstrapUid);

      const now = new Date().toISOString();
      const record: TdbkIdentityRecord = {
        uid: bootstrapUid,
        email: principal.email || userRecord.email,
        displayName: userRecord.displayName || 'System Bootstrap Master',
        roles: ['TDBK_MASTER_ADMIN'],
        permissions: ['*'],
        tenantId: null,
        branchId: null,
        isMaster: true,
        disabled: false,
        createdAt: now,
        updatedAt: now,
        assignedBy: bootstrapUid,
      };

      const claims: TdbkIdentityClaims = {
        roles: record.roles,
        permissions: record.permissions,
        tenantId: null,
        branchId: null,
        isMaster: true,
        metadata: {
          assignedAt: now,
          assignedBy: bootstrapUid,
        },
      };

      await firebaseIdentityManager.setTdbkClaims(bootstrapUid, claims);
      await tx.set(`/tenants/system/identities/${bootstrapUid}`, record as unknown as Record<string, unknown>);
      
      auditLogger.logEvent('SECURITY_CONFIGURATION_CHANGE', 'SYSTEM', 'MASTER_BOOTSTRAPPED', `user:${bootstrapUid}`, 'ALLOWED', { requestId });
      
      return record;
    });
  }

  /**
   * Initializes the authenticated user's first TDBK identity.
   *
   * This is intentionally separate from master-authorized promotion.
   * The authenticated principal can initialize ONLY itself as a
   * BUSINESS_OWNER for the purpose of starting a business portfolio.
   *
   * Idempotent: existing identities are returned unchanged.
   */
  public async initializeOwnerIdentity(
    context: SecurityContext
  ): Promise<TdbkIdentityRecord> {
    const { principal, requestId } = context;

    const existing = await tdbkIdentityRepository.getIdentity(principal.id);

    if (existing) {
      return existing;
    }

    const userRecord = await firebaseIdentityManager.getUserByUid(
      principal.id
    );

    const now = new Date().toISOString();

    const record: TdbkIdentityRecord = {
      uid: principal.id,
      email: principal.email || userRecord.email,
      displayName:
        userRecord.displayName ||
        principal.email ||
        'TDBK Business Owner',
      roles: ['BUSINESS_OWNER'],
      permissions: [
        'PORTFOLIO_READ',
        'PORTFOLIO_WRITE',
        'DBK_PROVISION',
        'DBK_MANAGE',
        'FINANCE_READ',
        'REPORTS_VIEW',
      ],
      tenantId: null,
      branchId: null,
      isMaster: false,
      disabled: false,
      createdAt: now,
      updatedAt: now,
      assignedBy: principal.id,
    };

    const claims: TdbkIdentityClaims = {
      roles: record.roles,
      permissions: record.permissions,
      tenantId: null,
      branchId: null,
      isMaster: false,
      metadata: {
        assignedAt: now,
        assignedBy: principal.id,
      },
    };

    await firebaseIdentityManager.setTdbkClaims(
      principal.id,
      claims
    );

    await tdbkIdentityRepository.saveIdentity(
      principal.id,
      record
    );

    auditLogger.logEvent(
      'SECURITY_CONFIGURATION_CHANGE',
      principal.id,
      'OWNER_IDENTITY_INITIALIZED',
      `user:${principal.id}`,
      'ALLOWED',
      {
        requestId,
        details: {
          selfInitialized: true,
          roles: record.roles,
          permissions: record.permissions,
          isMaster: false,
        },
      }
    );

    return record;
  }

  /**
   * Promotes a Firebase user to BUSINESS_OWNER.
   * RESTRICTED: TDBK MASTER ADMIN ONLY.
   */
  public async promoteToBusinessOwner(
    context: SecurityContext,
    request: PromoteOwnerRequest
  ): Promise<TdbkIdentityRecord> {
    const { principal, requestId } = context;

    // STRICT: Only Master Admin can promote a user to Business Owner
    masterAuthority.assertMasterAuthority(principal, 'PROMOTE_BUSINESS_OWNER', requestId);

    const existing = await tdbkIdentityRepository.getIdentity(request.targetUid);
    const existingRoles = existing?.roles || [];
    const updatedRoles = Array.from(new Set([...existingRoles, 'BUSINESS_OWNER']));

    const existingPerms = existing?.permissions || [];
    const ownerPerms = ['PORTFOLIO_READ', 'PORTFOLIO_WRITE', 'DBK_PROVISION', 'DBK_MANAGE', 'FINANCE_READ', 'REPORTS_VIEW'];
    const updatedPerms = Array.from(new Set([...existingPerms, ...ownerPerms]));

    const now = new Date().toISOString();
    const record: TdbkIdentityRecord = {
      uid: request.targetUid,
      email: request.email || existing?.email,
      ...(request.displayName || existing?.displayName
        ? { displayName: request.displayName || existing?.displayName }
        : {}),
      roles: updatedRoles,
      permissions: updatedPerms,
      tenantId: existing?.tenantId ?? null,
      branchId: existing?.branchId ?? null,
      isMaster: existing?.isMaster ?? false,
      disabled: false,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
      assignedBy: principal.id,
    };

    const claims: TdbkIdentityClaims = {
      roles: record.roles,
      permissions: record.permissions,
      tenantId: record.tenantId,
      branchId: record.branchId,
      isMaster: record.isMaster,
      metadata: {
        assignedAt: now,
        assignedBy: principal.id,
      },
    };

    await firebaseIdentityManager.setTdbkClaims(request.targetUid, claims);
    await tdbkIdentityRepository.saveIdentity(request.targetUid, record);

    auditLogger.logEvent(
      'SECURITY_CONFIGURATION_CHANGE',
      principal.id,
      'PROMOTED_TO_BUSINESS_OWNER',
      `user:${request.targetUid}`,
      'ALLOWED',
      {
        requestId,
        details: { targetUid: request.targetUid, previousRoles: existingRoles, newRoles: updatedRoles },
      }
    );

    return record;
  }

  /**
   * Promotes a user to OWNER_OPERATOR for a specific tenant/DBK.
   * Gated by Master Admin or Business Owner of the tenant.
   */
  public async promoteToOwnerOperator(
    context: SecurityContext,
    targetUid: string,
    tenantId: string,
    email?: string
  ): Promise<TdbkIdentityRecord> {
    const { principal, requestId } = context;

    // Only the portfolio owner or TDBK master may delegate owner-operator authority.
    await masterAuthority.assertTenantAuthority(context, tenantId, 'PROMOTE_OWNER_OPERATOR', requestId);
    if (!masterAuthority.isMasterAdmin(principal) && !masterAuthority.isBusinessOwner(principal)) {
      throw new AuthorizationError('Security Violation: Only the portfolio Business Owner or TDBK MASTER ADMIN may promote an OWNER_OPERATOR', requestId);
    }

    const existing = await tdbkIdentityRepository.getIdentity(targetUid);
    if (existing?.tenantId && existing.tenantId !== tenantId && !masterAuthority.isMasterAdmin(principal)) {
      throw new AuthorizationError('Security Violation: Cross-tenant identity reassignment requires TDBK MASTER ADMIN authority', requestId);
    }
    if (existing && (existing.isMaster || existing.roles.includes('TDBK_MASTER_ADMIN') || existing.roles.includes('BUSINESS_OWNER')) && !masterAuthority.isMasterAdmin(principal)) {
      throw new AuthorizationError('Security Violation: Protected identity cannot be converted to OWNER_OPERATOR', requestId);
    }
    const existingRoles = existing?.roles || [];
    const updatedRoles = Array.from(new Set([...existingRoles, 'OWNER_OPERATOR']));

    const operatorPerms = ['TENANT_ADMIN', 'BRANCH_MANAGE', 'STAFF_MANAGE', 'FINANCE_OPERATE', 'REPORTS_VIEW'];
    const updatedPerms = Array.from(new Set([...permissionsForRoles(updatedRoles), ...operatorPerms]));

    const now = new Date().toISOString();
    const record: TdbkIdentityRecord = {
      uid: targetUid,
      email: email || existing?.email,
      displayName: existing?.displayName,
      roles: updatedRoles,
      permissions: updatedPerms,
      tenantId,
      branchId: existing?.branchId ?? null,
      isMaster: false,
      disabled: false,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
      assignedBy: principal.id,
    };

    const claims: TdbkIdentityClaims = {
      roles: record.roles,
      permissions: record.permissions,
      tenantId: record.tenantId,
      branchId: record.branchId,
      isMaster: false,
      metadata: {
        assignedAt: now,
        assignedBy: principal.id,
      },
    };

    await firebaseIdentityManager.setTdbkClaims(targetUid, claims);
    await tdbkIdentityRepository.saveIdentity(targetUid, record);

    auditLogger.logEvent(
      'SECURITY_CONFIGURATION_CHANGE',
      principal.id,
      'PROMOTED_TO_OWNER_OPERATOR',
      `user:${targetUid}`,
      'ALLOWED',
      {
        tenantId,
        requestId,
        details: { targetUid, tenantId, updatedRoles },
      }
    );

    return record;
  }

  /**
   * Grants TDBK_MASTER_ADMIN authority to a user.
   * RESTRICTED: TDBK MASTER ADMIN ONLY.
   */
  public async grantMasterAdmin(
    context: SecurityContext,
    targetUid: string,
    email?: string
  ): Promise<TdbkIdentityRecord> {
    const { principal, requestId } = context;
    masterAuthority.assertMasterAuthority(principal, 'GRANT_MASTER_ADMIN', requestId);

    const existing = await tdbkIdentityRepository.getIdentity(targetUid);
    const existingRoles = existing?.roles || [];
    const updatedRoles = Array.from(new Set([...existingRoles, 'TDBK_MASTER_ADMIN']));

    const now = new Date().toISOString();
    const record: TdbkIdentityRecord = {
      uid: targetUid,
      email: email || existing?.email,
      displayName: existing?.displayName,
      roles: updatedRoles,
      permissions: ['*'],
      tenantId: null,
      branchId: null,
      isMaster: true,
      disabled: false,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
      assignedBy: principal.id,
    };

    const claims: TdbkIdentityClaims = {
      roles: record.roles,
      permissions: record.permissions,
      tenantId: null,
      branchId: null,
      isMaster: true,
      metadata: {
        assignedAt: now,
        assignedBy: principal.id,
      },
    };

    await firebaseIdentityManager.setTdbkClaims(targetUid, claims);
    await tdbkIdentityRepository.saveIdentity(targetUid, record);

    auditLogger.logEvent(
      'SECURITY_CONFIGURATION_CHANGE',
      principal.id,
      'GRANTED_TDBK_MASTER_ADMIN',
      `user:${targetUid}`,
      'ALLOWED',
      {
        requestId,
        details: { targetUid, grantedBy: principal.id },
      }
    );

    return record;
  }

  /**
   * Assigns a tenant-scoped role (BRANCH_MANAGER, STAFF, AUDITOR, etc.) to a user.
   */
  public async assignTenantRole(
    context: SecurityContext,
    request: AssignRoleRequest
  ): Promise<TdbkIdentityRecord> {
    const { principal, requestId } = context;

    const isMaster = masterAuthority.isMasterAdmin(principal);
    const isBusinessOwner = masterAuthority.isBusinessOwner(principal);
    if (['TDBK_MASTER_ADMIN', 'SYSTEM_ADMIN', 'BUSINESS_OWNER'].includes(request.role)) {
      throw new AuthorizationError('Security Violation: Protected platform and portfolio roles must use their dedicated master-authority operation', requestId);
    }
    if (!Object.prototype.hasOwnProperty.call(ROLE_DEFAULT_PERMISSIONS, request.role)) {
      throw new AuthorizationError(`Security Violation: Unsupported tenant role '${request.role}'`, requestId);
    }
    if (!isMaster && PROTECTED_TENANT_ROLES.has(request.role) && !isBusinessOwner) {
      throw new AuthorizationError('Security Violation: Privileged tenant roles may only be assigned by the portfolio Business Owner or TDBK MASTER ADMIN', requestId);
    }
    if (!isMaster && request.permissions?.includes('*')) {
      throw new AuthorizationError('Security Violation: Wildcard permissions may only be granted by TDBK MASTER ADMIN', requestId);
    }
    if (!isMaster && request.permissions?.some((permission) => !(ROLE_DEFAULT_PERMISSIONS[request.role] || []).includes(permission))) {
      throw new AuthorizationError('Security Violation: Requested permissions exceed the assigned role permission set', requestId);
    }

    // Tenant membership alone is not identity-administration authority.
    await masterAuthority.assertTenantAuthority(context, request.tenantId, 'ASSIGN_TENANT_ROLE', requestId);
    if (!isMaster && !isBusinessOwner && !principal.permissions?.includes('STAFF_MANAGE')) {
      throw new AuthorizationError('Security Violation: STAFF_MANAGE permission is required to assign tenant roles', requestId);
    }

    const existing = await tdbkIdentityRepository.getIdentity(request.targetUid);
    if (existing?.tenantId && existing.tenantId !== request.tenantId && !isMaster) {
      throw new AuthorizationError('Security Violation: Cross-tenant identity reassignment requires TDBK MASTER ADMIN authority', requestId);
    }
    if (existing && (existing.isMaster || existing.roles.includes('TDBK_MASTER_ADMIN') || existing.roles.includes('BUSINESS_OWNER')) && !isMaster) {
      throw new AuthorizationError('Security Violation: Protected identity cannot be modified by a tenant administrator', requestId);
    }

    const existingRoles = existing?.roles || [];
    const updatedRoles = Array.from(new Set([...existingRoles, request.role]));

    const defaultPerms = ROLE_DEFAULT_PERMISSIONS;

    const addedPerms = request.permissions || defaultPerms[request.role] || [];
    const updatedPerms = isMaster
      ? Array.from(new Set([...(existing?.permissions || []), ...addedPerms]))
      : permissionsForRoles(updatedRoles);

    const now = new Date().toISOString();
    const record: TdbkIdentityRecord = {
      uid: request.targetUid,
      email: existing?.email,
      displayName: existing?.displayName,
      roles: updatedRoles,
      permissions: updatedPerms,
      tenantId: request.tenantId,
      branchId: request.branchId ?? existing?.branchId ?? null,
      isMaster: existing?.isMaster ?? false,
      disabled: false,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
      assignedBy: principal.id,
    };

    const claims: TdbkIdentityClaims = {
      roles: record.roles,
      permissions: record.permissions,
      tenantId: record.tenantId,
      branchId: record.branchId,
      isMaster: record.isMaster,
      metadata: {
        assignedAt: now,
        assignedBy: principal.id,
      },
    };

    await firebaseIdentityManager.setTdbkClaims(request.targetUid, claims);
    await tdbkIdentityRepository.saveIdentity(request.targetUid, record);

    auditLogger.logEvent(
      'SECURITY_CONFIGURATION_CHANGE',
      principal.id,
      'TENANT_ROLE_ASSIGNED',
      `user:${request.targetUid}`,
      'ALLOWED',
      {
        tenantId: request.tenantId,
        branchId: request.branchId,
        requestId,
        details: { targetUid: request.targetUid, assignedRole: request.role },
      }
    );

    return record;
  }

  /**
   * Revokes a specific role or all TDBK roles from a user.
   */
  public async revokeRole(
    context: SecurityContext,
    request: RevokeRoleRequest
  ): Promise<TdbkIdentityRecord> {
    const { principal, requestId } = context;

    const existing = await tdbkIdentityRepository.getIdentity(request.targetUid);
    if (!existing) {
      throw new KernelError('NOT_FOUND', `Identity for UID '${request.targetUid}' not found`, 404, requestId);
    }

    // If target has master admin, only Master Admin can revoke it
    if (existing.isMaster || existing.roles.includes('TDBK_MASTER_ADMIN')) {
      masterAuthority.assertMasterAuthority(principal, 'REVOKE_MASTER_ADMIN', requestId);
    } else if (existing.roles.includes('BUSINESS_OWNER')) {
      masterAuthority.assertMasterAuthority(principal, 'REVOKE_BUSINESS_OWNER', requestId);
    } else if (existing.tenantId) {
      await masterAuthority.assertTenantAuthority(context, existing.tenantId, 'REVOKE_TENANT_ROLE', requestId);
      const isMaster = masterAuthority.isMasterAdmin(principal);
      const isBusinessOwner = masterAuthority.isBusinessOwner(principal);
      if (!isMaster && !isBusinessOwner && !principal.permissions?.includes('STAFF_MANAGE')) {
        throw new AuthorizationError('Security Violation: STAFF_MANAGE permission is required to revoke tenant roles', requestId);
      }
      if (!isMaster && !isBusinessOwner && (existing.roles.some((role) => PROTECTED_TENANT_ROLES.has(role)) || (request.role && PROTECTED_TENANT_ROLES.has(request.role)))) {
        throw new AuthorizationError('Security Violation: Only the portfolio Business Owner or TDBK MASTER ADMIN may revoke privileged tenant roles', requestId);
      }
    } else if (!masterAuthority.isMasterAdmin(principal)) {
      throw new AuthorizationError('Security Violation: Unauthorized role revocation attempt on global identity', requestId);
    }

    let updatedRoles = existing.roles;
    let isMaster = existing.isMaster;

    if (!request.role) {
      // Revoke all roles
      updatedRoles = [];
      isMaster = false;
      await firebaseIdentityManager.removeTdbkClaims(request.targetUid);
    } else {
      updatedRoles = existing.roles.filter((r) => r !== request.role);
      if (request.role === 'TDBK_MASTER_ADMIN') {
        isMaster = false;
      }
      const claims: TdbkIdentityClaims = {
        roles: updatedRoles,
        permissions: permissionsForRoles(updatedRoles),
        tenantId: existing.tenantId,
        branchId: existing.branchId,
        isMaster,
      };
      await firebaseIdentityManager.setTdbkClaims(request.targetUid, claims);
    }

    const now = new Date().toISOString();
    const updatedRecord: TdbkIdentityRecord = {
      ...existing,
      roles: updatedRoles,
      permissions: request.role ? permissionsForRoles(updatedRoles) : [],
      isMaster,
      updatedAt: now,
      assignedBy: principal.id,
    };

    await tdbkIdentityRepository.saveIdentity(request.targetUid, updatedRecord);

    auditLogger.logEvent(
      'SECURITY_CONFIGURATION_CHANGE',
      principal.id,
      'ROLE_REVOKED',
      `user:${request.targetUid}`,
      'ALLOWED',
      {
        tenantId: existing.tenantId,
        requestId,
        details: { targetUid: request.targetUid, revokedRole: request.role || 'ALL' },
      }
    );

    return updatedRecord;
  }

  /**
   * Retrieves identity record for UID.
   */
  public async getIdentity(context: SecurityContext, uid: string): Promise<TdbkIdentityRecord | null> {
    const { principal, requestId } = context;

    // Users can read their own identity without restriction
    if (principal.id === uid) {
      return await tdbkIdentityRepository.getIdentity(uid);
    }

    // TDBK_MASTER_ADMIN can read any identity
    if (masterAuthority.isMasterAdmin(principal)) {
      return await tdbkIdentityRepository.getIdentity(uid);
    }

    const target = await tdbkIdentityRepository.getIdentity(uid);
    if (!target) {
      return null;
    }

    // If target has a tenant, verify tenant authority
    if (target.tenantId) {
      await masterAuthority.assertTenantAuthority(context, target.tenantId, 'GET_IDENTITY', requestId);
      return target;
    }

    // If target has no tenant and caller is not Master Admin, access is denied
    throw new AuthorizationError('Security Violation: Insufficient permissions to view identity profile', requestId);
  }

  /**
   * Lists identities, optionally filtered by tenant.
   */
  public async listIdentities(context: SecurityContext, tenantId?: string): Promise<TdbkIdentityRecord[]> {
    const { principal, requestId } = context;

    if (tenantId) {
      await masterAuthority.assertTenantAuthority(context, tenantId, 'LIST_IDENTITIES', requestId);
      return await tdbkIdentityRepository.listIdentities(tenantId);
    }

    // Global identity listing without tenantId filter requires Master Admin
    masterAuthority.assertMasterAuthority(principal, 'LIST_ALL_IDENTITIES', requestId);
    return await tdbkIdentityRepository.listIdentities();
  }
}

export const tdbkIdentityService = TdbkIdentityService.getInstance();

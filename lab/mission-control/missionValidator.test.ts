import { describe, expect, it } from 'vitest';
import { getReadyTasks, validateMission } from './missionValidator';
import type { LabMission } from './types';

const mission: LabMission = {
  schemaVersion: 1,
  id: 'supermarket-001',
  title: 'Supermarket operational readiness',
  objective: 'Verify the retail DBK and its customer-facing operations.',
  status: 'planned',
  createdAt: '2026-12-05T00:00:00.000Z',
  repository: {
    fullName: 'thuram34/tdbk-v2-platform',
    baseBranch: 'main',
    workingBranch: 'feat/retail-supermarket-pos-24h',
  },
  tasks: [
    {
      id: 'inspect-preview',
      title: 'Inspect supermarket preview',
      objective: 'Verify the deployed preview and identify runtime blockers.',
      status: 'passed',
      dependsOn: [],
      actionClass: 'read_only',
      approvalRequired: false,
      acceptanceCriteria: ['Preview responds and renders the supermarket route.'],
    },
    {
      id: 'verify-auth',
      title: 'Verify authentication',
      objective: 'Confirm Firebase authentication is configured and operational.',
      status: 'pending',
      dependsOn: ['inspect-preview'],
      actionClass: 'read_only',
      approvalRequired: false,
      acceptanceCriteria: ['Authorized staff can sign in.'],
    },
    {
      id: 'release-production',
      title: 'Release to production',
      objective: 'Deploy the approved supermarket release.',
      status: 'pending',
      dependsOn: ['verify-auth'],
      actionClass: 'consequential',
      approvalRequired: true,
      acceptanceCriteria: ['Production release is explicitly approved and verified.'],
    },
  ],
  evidence: [],
};

describe('LAB mission control contracts', () => {
  it('accepts a valid mission manifest', () => {
    expect(validateMission(mission)).toEqual({ valid: true, errors: [] });
  });

  it('only exposes tasks whose dependencies have passed', () => {
    expect(getReadyTasks(mission).map((task) => task.id)).toEqual(['verify-auth']);
  });

  it('rejects consequential tasks without approval', () => {
    const unsafe = structuredClone(mission);
    unsafe.tasks[2].approvalRequired = false;
    expect(validateMission(unsafe).errors).toContain(
      'Consequential task release-production must require approval.',
    );
  });

  it('rejects dependency cycles', () => {
    const cyclic = structuredClone(mission);
    cyclic.tasks[0].dependsOn = ['verify-auth'];
    expect(validateMission(cyclic).errors).toContain(
      'Task dependencies must form an acyclic graph.',
    );
  });
});

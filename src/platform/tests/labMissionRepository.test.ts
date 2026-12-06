import { beforeEach, describe, expect, it } from 'vitest';
import { firestoreClient } from '../../persistence/firestore/firestoreClient';
import { TestMemoryFirestoreDriver } from '../../persistence/firestore/driver/testMemoryFirestoreDriver';
import { LabMissionRepository } from '../../persistence/firestore/repositories/labMissionRepository';
import type { LabMission } from '../lab/missionTypes';

describe('LabMissionRepository', () => {
  let repository: LabMissionRepository;
  beforeEach(() => {
    firestoreClient.setDriverForTesting(new TestMemoryFirestoreDriver());
    repository = new LabMissionRepository();
  });

  const manifest = (): LabMission => ({
    schemaVersion: 1, id: 'mission-001', title: 'Supermarket readiness',
    objective: 'Verify the physical supermarket release', status: 'planned',
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), revision: 0,
    repository: { fullName: 'thuram34/tdbk-v2-platform', baseBranch: 'main', workingBranch: 'feat/retail-supermarket-pos-24h' },
    tasks: [
      { id: 'inspect', title: 'Inspect source', objective: 'Review code', status: 'pending', dependsOn: [], actionClass: 'read_only', approvalRequired: false, acceptanceCriteria: ['Inspection evidence exists'] },
      { id: 'release', title: 'Release', objective: 'Deploy production', status: 'pending', dependsOn: ['inspect'], actionClass: 'consequential', approvalRequired: true, acceptanceCriteria: ['Approval exists'] },
    ],
    evidence: [],
  });

  it('creates and lists a durable mission', async () => {
    const created = await repository.create(manifest());
    expect(created.revision).toBe(1);
    expect((await repository.list()).map(item => item.id)).toEqual(['mission-001']);
  });

  it('rejects task progress until dependencies pass', async () => {
    const created = await repository.create(manifest());
    await expect(repository.updateTask({ missionId: created.id, taskId: 'release', status: 'in_progress', expectedRevision: 1 }))
      .rejects.toThrow('dependencies have not passed');
  });

  it('enforces optimistic concurrency and consequential approval boundary', async () => {
    const created = await repository.create(manifest());
    const updated = await repository.updateTask({ missionId: created.id, taskId: 'inspect', status: 'passed', expectedRevision: 1 });
    expect(updated.revision).toBe(2);
    await expect(repository.updateTask({ missionId: created.id, taskId: 'release', status: 'passed', expectedRevision: 2 }))
      .rejects.toThrow('separate recorded approval');
    await expect(repository.updateTask({ missionId: created.id, taskId: 'inspect', status: 'failed', expectedRevision: 1 }))
      .rejects.toThrow('revision conflict');
  });

  it('rejects unknown dependencies and cyclic task graphs', async () => {
    const unknown = manifest();
    unknown.tasks[1].dependsOn = ['missing-task'];
    await expect(repository.create(unknown)).rejects.toThrow('unknown task');
    const cyclic = manifest();
    cyclic.tasks[0].dependsOn = ['release'];
    await expect(repository.create(cyclic)).rejects.toThrow('acyclic graph');
  });

  it('rejects unsafe mission ids and consequential tasks without approval', async () => {
    await expect(repository.get('../escape')).rejects.toThrow('Invalid mission id');
    const invalid = manifest();
    invalid.tasks[1].approvalRequired = false;
    await expect(repository.create(invalid)).rejects.toThrow('must require explicit approval');
  });
});

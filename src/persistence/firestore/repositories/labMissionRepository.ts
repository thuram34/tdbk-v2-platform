import { firestoreClient } from '../firestoreClient';
import type { LabMission, LabMissionEvidence, LabTaskStatus } from '../../../platform/lab/missionTypes';

const SAFE_ID = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/;
const TASK_STATUSES = new Set<LabTaskStatus>(['pending', 'ready', 'in_progress', 'blocked', 'passed', 'failed', 'skipped']);

function validateMissionGraph(mission: LabMission): void {
  const byId = new Map(mission.tasks.map(task => [task.id, task]));
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (id: string): void => {
    if (visiting.has(id)) throw new Error('Mission task dependencies must form an acyclic graph.');
    if (visited.has(id)) return;
    const task = byId.get(id);
    if (!task) throw new Error('Mission dependency references an unknown task.');
    visiting.add(id);
    for (const dependency of task.dependsOn || []) {
      if (!byId.has(dependency)) throw new Error('Mission dependency references an unknown task.');
      if (dependency === id) throw new Error('Mission task cannot depend on itself.');
      visit(dependency);
    }
    visiting.delete(id);
    visited.add(id);
  };
  for (const task of mission.tasks) visit(task.id);
  const evidenceIds = new Set<string>();
  for (const item of mission.evidence) {
    if (evidenceIds.has(item.id)) throw new Error('Mission evidence ids must be unique.');
    evidenceIds.add(item.id);
    if (!byId.has(item.taskId)) throw new Error('Mission evidence references an unknown task.');
  }
}

export class LabMissionRepository {
  private path(id: string): string {
    if (!SAFE_ID.test(id)) throw new Error('Invalid mission id.');
    return '/system/labMissions/' + id;
  }

  async get(id: string): Promise<LabMission | null> {
    return firestoreClient.get<LabMission>(this.path(id));
  }

  async list(): Promise<LabMission[]> {
    const missions = await firestoreClient.listCollection<LabMission>('/system/labMissions');
    return missions.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async create(mission: LabMission): Promise<LabMission> {
    const path = this.path(mission.id);
    if (mission.schemaVersion !== 1 || !mission.title.trim() || !mission.objective.trim()) {
      throw new Error('Invalid mission manifest.');
    }
    if (!mission.repository?.fullName?.includes('/') || !Array.isArray(mission.tasks) || !Array.isArray(mission.evidence)) {
      throw new Error('Mission repository, tasks and evidence are required.');
    }
    const ids = mission.tasks.map(task => task.id);
    if (new Set(ids).size !== ids.length || mission.tasks.some(task => !task.id || !task.acceptanceCriteria?.length)) {
      throw new Error('Mission task ids must be unique and each task must define acceptance criteria.');
    }
    if (mission.tasks.some(task => task.actionClass === 'consequential' && !task.approvalRequired)) {
      throw new Error('Consequential mission tasks must require explicit approval.');
    }
    validateMissionGraph(mission);
    const now = new Date().toISOString();
    const record: LabMission = { ...mission, createdAt: mission.createdAt || now, updatedAt: now, revision: 1 };
    return firestoreClient.runTransaction(async tx => {
      const existing = await tx.get<LabMission>(path);
      if (existing) {
        if (existing.repository.fullName !== record.repository.fullName || existing.title !== record.title) {
          throw new Error('Mission id is already bound to a different mission.');
        }
        return existing;
      }
      await tx.set(path, record as unknown as Record<string, unknown>);
      return record;
    });
  }

  async updateTask(input: {
    missionId: string;
    taskId: string;
    status: LabTaskStatus;
    expectedRevision: number;
    evidence?: LabMissionEvidence;
  }): Promise<LabMission> {
    if (!TASK_STATUSES.has(input.status)) throw new Error('Unsupported mission task status.');
    const path = this.path(input.missionId);
    return firestoreClient.runTransaction(async tx => {
      const current = await tx.get<LabMission>(path);
      if (!current) throw new Error('Mission not found.');
      if (current.revision !== input.expectedRevision) throw new Error('Mission revision conflict. Refresh before retrying.');
      const taskIndex = current.tasks.findIndex(task => task.id === input.taskId);
      if (taskIndex < 0) throw new Error('Mission task not found.');
      const task = current.tasks[taskIndex];
      if (input.status === 'ready' || input.status === 'in_progress' || input.status === 'passed') {
        const dependencies = new Set(current.tasks.filter(item => item.status === 'passed').map(item => item.id));
        if (!task.dependsOn.every(id => dependencies.has(id))) {
          throw new Error('Mission task dependencies have not passed.');
        }
      }
      if (input.status === 'passed' && task.actionClass === 'consequential' && task.approvalRequired) {
        throw new Error('Consequential task cannot be marked passed without a separate recorded approval.');
      }
      if (input.evidence && (input.evidence.taskId !== task.id || !input.evidence.id || !input.evidence.source || !input.evidence.summary)) {
        throw new Error('Mission evidence must identify its task, source and summary.');
      }
      const evidence = input.evidence
        ? current.evidence.some(item => item.id === input.evidence?.id)
          ? current.evidence
          : [...current.evidence, input.evidence]
        : current.evidence;
      const tasks = current.tasks.map((item, index) => index === taskIndex ? { ...item, status: input.status } : item);
      const next: LabMission = {
        ...current,
        tasks,
        evidence,
        status: tasks.every(item => ['passed', 'skipped'].includes(item.status)) ? 'completed'
          : tasks.some(item => item.status === 'blocked' || item.status === 'failed') ? 'blocked' : 'active',
        updatedAt: new Date().toISOString(),
        revision: current.revision + 1,
      };
      await tx.set(path, next as unknown as Record<string, unknown>);
      return next;
    });
  }
}

export const labMissionRepository = new LabMissionRepository();

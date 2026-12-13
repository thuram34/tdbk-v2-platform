import type { LabMission, MissionTask } from './types';

export interface MissionValidationResult {
  valid: boolean;
  errors: string[];
}

function hasCycle(tasks: MissionTask[]): boolean {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const visiting = new Set<string>();
  const visited = new Set<string>();

  const visit = (id: string): boolean => {
    if (visiting.has(id)) return true;
    if (visited.has(id)) return false;
    visiting.add(id);
    const task = byId.get(id);
    for (const dependency of task?.dependsOn ?? []) {
      if (visit(dependency)) return true;
    }
    visiting.delete(id);
    visited.add(id);
    return false;
  };

  return tasks.some((task) => visit(task.id));
}

export function validateMission(mission: LabMission): MissionValidationResult {
  const errors: string[] = [];
  if (mission.schemaVersion !== 1) errors.push('Unsupported mission schema version.');
  if (!mission.id.trim()) errors.push('Mission id is required.');
  if (!mission.title.trim()) errors.push('Mission title is required.');
  if (!mission.objective.trim()) errors.push('Mission objective is required.');
  if (!mission.repository.fullName.includes('/')) errors.push('Repository must use owner/name format.');

  const ids = mission.tasks.map((task) => task.id);
  const uniqueIds = new Set(ids);
  if (uniqueIds.size !== ids.length) errors.push('Task ids must be unique.');

  const knownIds = new Set(ids);
  for (const task of mission.tasks) {
    if (!task.id.trim()) errors.push('Every task requires an id.');
    if (!task.title.trim()) errors.push(`Task ${task.id || '(unknown)'} requires a title.`);
    for (const dependency of task.dependsOn) {
      if (!knownIds.has(dependency)) {
        errors.push(`Task ${task.id} references unknown dependency ${dependency}.`);
      }
      if (dependency === task.id) {
        errors.push(`Task ${task.id} cannot depend on itself.`);
      }
    }
    if (task.actionClass === 'consequential' && !task.approvalRequired) {
      errors.push(`Consequential task ${task.id} must require approval.`);
    }
    if (task.acceptanceCriteria.length === 0) {
      errors.push(`Task ${task.id} must define at least one acceptance criterion.`);
    }
  }

  if (hasCycle(mission.tasks)) errors.push('Task dependencies must form an acyclic graph.');

  const evidenceIds = mission.evidence.map((item) => item.id);
  if (new Set(evidenceIds).size !== evidenceIds.length) errors.push('Evidence ids must be unique.');
  for (const item of mission.evidence) {
    if (!knownIds.has(item.taskId)) errors.push(`Evidence ${item.id} references unknown task ${item.taskId}.`);
  }

  return { valid: errors.length === 0, errors };
}

export function getReadyTasks(mission: LabMission): MissionTask[] {
  const passed = new Set(mission.tasks.filter((task) => task.status === 'passed').map((task) => task.id));
  return mission.tasks.filter((task) =>
    (task.status === 'pending' || task.status === 'ready') &&
    task.dependsOn.every((dependency) => passed.has(dependency))
  );
}

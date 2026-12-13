export type MissionStatus = 'planned' | 'active' | 'blocked' | 'completed' | 'cancelled';
export type TaskStatus = 'pending' | 'ready' | 'in_progress' | 'blocked' | 'passed' | 'failed' | 'skipped';
export type ActionClass = 'read_only' | 'reversible_change' | 'consequential';

export interface MissionTask {
  id: string;
  title: string;
  objective: string;
  status: TaskStatus;
  dependsOn: string[];
  actionClass: ActionClass;
  approvalRequired: boolean;
  acceptanceCriteria: string[];
}

export interface MissionEvidence {
  id: string;
  taskId: string;
  kind: 'browser_snapshot' | 'workflow_run' | 'test_result' | 'deployment' | 'operator_note';
  capturedAt: string;
  source: string;
  summary: string;
  verified: boolean;
}

export interface LabMission {
  schemaVersion: 1;
  id: string;
  title: string;
  objective: string;
  status: MissionStatus;
  createdAt: string;
  deadlineAt?: string;
  repository: {
    fullName: string;
    baseBranch: string;
    workingBranch: string;
  };
  tasks: MissionTask[];
  evidence: MissionEvidence[];
}

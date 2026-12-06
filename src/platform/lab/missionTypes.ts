export type LabMissionStatus = 'planned' | 'active' | 'blocked' | 'completed' | 'cancelled';
export type LabTaskStatus = 'pending' | 'ready' | 'in_progress' | 'blocked' | 'passed' | 'failed' | 'skipped';
export type LabActionClass = 'read_only' | 'reversible_change' | 'consequential';

export interface LabMissionTask {
  id: string;
  title: string;
  objective: string;
  status: LabTaskStatus;
  dependsOn: string[];
  actionClass: LabActionClass;
  approvalRequired: boolean;
  acceptanceCriteria: string[];
}

export interface LabMissionEvidence {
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
  status: LabMissionStatus;
  createdAt: string;
  updatedAt: string;
  revision: number;
  deadlineAt?: string;
  repository: { fullName: string; baseBranch: string; workingBranch: string };
  tasks: LabMissionTask[];
  evidence: LabMissionEvidence[];
}

export interface LabMissionUpdate {
  mission: LabMission;
  changed: boolean;
}

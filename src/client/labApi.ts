export interface LabStatusResponse {
  status: 'SUCCESS';
  checkedAt: string;
  platform: {
    environment: string;
    nodeVersion: string;
    health: unknown;
  };
  browserWorker: {
    status: 'NOT_CONFIGURED' | 'ONLINE' | 'UNREACHABLE';
    details: {
      version?: string;
      browser?: string;
      activeJobs?: number;
      activeSessions?: number;
      allowlistConfigured?: boolean;
    };
  };
  capabilities: Record<string, 'AVAILABLE' | 'IMPLEMENTED' | 'PLANNED'>;
}

export async function getLabStatus(idToken: string): Promise<LabStatusResponse> {
  const response = await fetch('/api/lab/status', {
    method: 'GET',
    headers: { Authorization: 'Bearer ' + idToken },
    cache: 'no-store',
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(data?.error?.message || 'LAB status request failed (' + response.status + ').');
  }
  return data as LabStatusResponse;
}

export interface LabMissionSummary {
  id: string;
  title: string;
  objective: string;
  status: 'planned' | 'active' | 'blocked' | 'completed' | 'cancelled';
  revision: number;
  updatedAt: string;
  tasks: Array<{ id: string; title: string; status: string; actionClass: string; approvalRequired: boolean }>;
  evidence: Array<{ id: string; verified: boolean; summary: string }>;
}

export async function getLabMissions(idToken: string): Promise<LabMissionSummary[]> {
  const response = await fetch('/api/lab/missions', {
    method: 'GET',
    headers: { Authorization: 'Bearer ' + idToken },
    cache: 'no-store',
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(data?.error?.message || 'LAB mission request failed (' + response.status + ').');
  }
  return Array.isArray(data?.missions) ? data.missions as LabMissionSummary[] : [];
}

export interface CreateLabMissionInput {
  schemaVersion: 1;
  id: string;
  title: string;
  objective: string;
  status: 'planned' | 'active';
  createdAt: string;
  repository: { fullName: string; baseBranch: string; workingBranch: string };
  tasks: Array<{
    id: string; title: string; objective: string; status: string; dependsOn: string[];
    actionClass: 'read_only' | 'reversible_change' | 'consequential';
    approvalRequired: boolean; acceptanceCriteria: string[];
  }>;
  evidence: Array<{ id: string; taskId: string; kind: 'operator_note'; capturedAt: string; source: string; summary: string; verified: boolean }>;
}

export async function createLabMission(idToken: string, mission: CreateLabMissionInput): Promise<LabMissionSummary> {
  const response = await fetch('/api/lab/missions', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + idToken, 'Content-Type': 'application/json' },
    body: JSON.stringify(mission),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(data?.error?.message || 'LAB mission creation failed (' + response.status + ').');
  }
  return data.mission as LabMissionSummary;
}

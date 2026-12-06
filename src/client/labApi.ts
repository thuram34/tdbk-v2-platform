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

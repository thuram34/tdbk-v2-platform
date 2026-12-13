import { firestoreClient } from '../../persistence/firestore/firestoreClient';
import { LabEnvironment, LabProject } from '../types';

/**
 * Server-side repository for TDBK Lab control-plane metadata.
 *
 * The /system namespace is deliberately outside tenant paths. Firestore rules
 * deny client access by default; this repository is intended for trusted
 * server execution through the authoritative Firestore driver.
 */
export class LabRegistryRepository {
  private static readonly ROOT = '/system/tdbk_lab';

  private projectPath(projectId: string): string {
    return `${LabRegistryRepository.ROOT}/projects/${projectId}`;
  }

  private environmentPath(projectId: string, environmentId: string): string {
    return `${this.projectPath(projectId)}/environments/${environmentId}`;
  }

  async getProject(projectId: string): Promise<LabProject | null> {
    return firestoreClient.get<LabProject>(this.projectPath(projectId));
  }

  async listProjects(): Promise<LabProject[]> {
    return firestoreClient.listCollection<LabProject>(`${LabRegistryRepository.ROOT}/projects`);
  }

  async createProject(project: LabProject): Promise<void> {
    await firestoreClient.runTransaction(async (transaction) => {
      const path = this.projectPath(project.projectId);
      const existing = await transaction.get<LabProject>(path);
      if (existing) throw new Error(`LAB_PROJECT_EXISTS:${project.projectId}`);
      await transaction.set(path, project as unknown as Record<string, unknown>);
    });
  }

  async getEnvironment(projectId: string, environmentId: string): Promise<LabEnvironment | null> {
    return firestoreClient.get<LabEnvironment>(this.environmentPath(projectId, environmentId));
  }

  async listEnvironments(projectId: string): Promise<LabEnvironment[]> {
    return firestoreClient.listCollection<LabEnvironment>(
      `${this.projectPath(projectId)}/environments`,
    );
  }

  async createEnvironment(environment: LabEnvironment): Promise<void> {
    await firestoreClient.runTransaction(async (transaction) => {
      const projectPath = this.projectPath(environment.projectId);
      const project = await transaction.get<LabProject>(projectPath);
      if (!project || project.status === 'ARCHIVED') {
        throw new Error(`LAB_PROJECT_NOT_AVAILABLE:${environment.projectId}`);
      }

      const path = this.environmentPath(environment.projectId, environment.environmentId);
      const existing = await transaction.get<LabEnvironment>(path);
      if (existing) throw new Error(`LAB_ENVIRONMENT_EXISTS:${environment.environmentId}`);

      await transaction.set(path, environment as unknown as Record<string, unknown>);
    });
  }
}

export const labRegistryRepository = new LabRegistryRepository();

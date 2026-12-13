import { KernelError } from '../../../kernel/errors/kernelErrors';
import { SecurityContext } from '../../../kernel/types';
import { labRegistryService } from '../../labRegistryService';
import {
  createSecretBackedGitHubApiClient,
  GitHubApiClient,
  GitHubBranchSnapshot,
  GitHubPullRequestSnapshot,
  GitHubRepositorySnapshot,
  GitHubWorkflowRunSnapshot,
} from './githubApiClient';

export interface GitHubProjectInspection {
  projectId: string;
  repository: GitHubRepositorySnapshot;
  branches: GitHubBranchSnapshot[];
  openPullRequests: GitHubPullRequestSnapshot[];
  workflowRuns: GitHubWorkflowRunSnapshot[];
}

/**
 * Read-only project inspection joins the internal project registry to the
 * registered GitHub repository. It never accepts an arbitrary repository
 * name from a caller, preventing the connector from becoming an open proxy.
 */
export class GitHubProjectInspectionService {
  constructor(private readonly client: GitHubApiClient) {}

  async inspectProject(context: SecurityContext, projectId: string): Promise<GitHubProjectInspection> {
    const projects = await labRegistryService.listProjects(context);
    const project = projects.find((candidate) => candidate.projectId === projectId);
    if (!project) {
      throw new KernelError('NOT_FOUND', 'TDBK Lab project was not found.', 404, context.requestId);
    }

    const repositoryName = project.repository.fullName;
    const [repository, branches, openPullRequests, workflowRuns] = await Promise.all([
      this.client.getRepository(repositoryName),
      this.client.listBranches(repositoryName),
      this.client.listOpenPullRequests(repositoryName),
      this.client.listWorkflowRuns(repositoryName),
    ]);

    if (repository.full_name.toLowerCase() !== repositoryName.toLowerCase()) {
      throw new KernelError('INTEGRATION_UNAVAILABLE', 'GitHub returned a repository identity that does not match the registered project.', 502, context.requestId);
    }

    return {
      projectId,
      repository,
      branches,
      openPullRequests,
      workflowRuns,
    };
  }
}

export const githubProjectInspectionService = new GitHubProjectInspectionService(
  createSecretBackedGitHubApiClient(),
);

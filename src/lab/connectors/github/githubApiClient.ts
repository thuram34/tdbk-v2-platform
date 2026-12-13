import { resolveConnectorSecret } from '../../../orchestration/bridge/connectorSecretResolver';

export interface GitHubRepositorySnapshot {
  id: number;
  full_name: string;
  private: boolean;
  default_branch: string;
  html_url: string;
  archived: boolean;
  disabled: boolean;
}

export interface GitHubBranchSnapshot {
  name: string;
  commit: { sha: string };
  protected: boolean;
}

export interface GitHubPullRequestSnapshot {
  number: number;
  title: string;
  state: string;
  draft: boolean;
  html_url: string;
  head: { ref: string; sha: string };
  base: { ref: string; sha: string };
}

export interface GitHubWorkflowRunSnapshot {
  id: number;
  name: string;
  status: string;
  conclusion: string | null;
  html_url: string;
  head_sha: string;
  head_branch: string;
  created_at: string;
  updated_at: string;
}

const REPOSITORY_PATTERN = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

/**
 * Read-only GitHub REST connector. Token resolution is server-side and
 * injected, making credential handling testable without persisting secrets.
 */
export class GitHubApiClient {
  constructor(
    private readonly resolveToken: () => Promise<string>,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  private assertRepository(fullName: string): void {
    if (!REPOSITORY_PATTERN.test(fullName)) {
      throw new Error('GitHub repository must use owner/repository format.');
    }
  }

  private async request<T>(path: string): Promise<T> {
    const token = await this.resolveToken();
    if (!token?.trim()) throw new Error('GitHub connector token is not configured.');

    const response = await this.fetchImpl(`https://api.github.com${path}`, {
      method: 'GET',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'X-GitHub-Api-Version': '2022-11-28',
      },
    });

    if (!response.ok) {
      throw new Error(`GitHub API request failed with HTTP ${response.status}.`);
    }
    return response.json() as Promise<T>;
  }

  getRepository(fullName: string): Promise<GitHubRepositorySnapshot> {
    this.assertRepository(fullName);
    return this.request<GitHubRepositorySnapshot>(`/repos/${fullName}`);
  }

  async listBranches(fullName: string): Promise<GitHubBranchSnapshot[]> {
    this.assertRepository(fullName);
    return this.request<GitHubBranchSnapshot[]>(`/repos/${fullName}/branches?per_page=100`);
  }

  async listOpenPullRequests(fullName: string): Promise<GitHubPullRequestSnapshot[]> {
    this.assertRepository(fullName);
    return this.request<GitHubPullRequestSnapshot[]>(`/repos/${fullName}/pulls?state=open&per_page=100`);
  }

  async listWorkflowRuns(fullName: string): Promise<GitHubWorkflowRunSnapshot[]> {
    this.assertRepository(fullName);
    const result = await this.request<{ workflow_runs: GitHubWorkflowRunSnapshot[] }>(
      `/repos/${fullName}/actions/runs?per_page=100`,
    );
    return result.workflow_runs || [];
  }
}

/**
 * Production factory: only the Secret Manager resource name is configured in
 * runtime environment. The token value is resolved server-side and never
 * stored in the Lab registry or returned to callers.
 */
export function createSecretBackedGitHubApiClient(): GitHubApiClient {
  return new GitHubApiClient(async () => {
    const secretResource = process.env.TDBK_LAB_GITHUB_TOKEN_SECRET_RESOURCE;
    if (!secretResource) {
      throw new Error('TDBK Lab GitHub token Secret Manager reference is not configured.');
    }
    if (!/^projects\/[^/]+\/secrets\/[^/]+(?:\/versions\/(?:latest|[0-9]+))?$/.test(secretResource)) {
      throw new Error('TDBK Lab GitHub token Secret Manager reference is invalid.');
    }
    return resolveConnectorSecret({ provider: 'GCP_SECRET_MANAGER', name: secretResource });
  });
}

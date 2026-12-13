import { describe, expect, it, vi } from 'vitest';
import { GitHubApiClient } from '../connectors/github/githubApiClient';

const response = (payload: unknown, status = 200): Response => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => payload,
}) as Response;

describe('TDBK Lab GitHub API client', () => {
  it('uses authenticated read-only requests for repository inspection', async () => {
    const fetchMock = vi.fn(async () => response({
      id: 42,
      full_name: 'TUMOS/Publisher-',
      private: true,
      default_branch: 'main',
      html_url: 'https://github.com/TUMOS/Publisher-',
      archived: false,
      disabled: false,
    }));
    const client = new GitHubApiClient(async () => 'test-token', fetchMock as unknown as typeof fetch);

    const repository = await client.getRepository('TUMOS/Publisher-');

    expect(repository.full_name).toBe('TUMOS/Publisher-');
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.github.com/repos/TUMOS/Publisher-',
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({
          Authorization: 'Bearer test-token',
          Accept: 'application/vnd.github+json',
        }),
      }),
    );
  });

  it('rejects malformed repository identifiers before making a request', async () => {
    const fetchMock = vi.fn();
    const client = new GitHubApiClient(async () => 'test-token', fetchMock as unknown as typeof fetch);

    await expect(client.listBranches('TUMOS/Publisher-/../../secrets')).rejects.toThrow(
      'GitHub repository must use owner/repository format.',
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('surfaces provider failures without leaking response bodies', async () => {
    const fetchMock = vi.fn(async () => response({ message: 'private diagnostic' }, 403));
    const client = new GitHubApiClient(async () => 'test-token', fetchMock as unknown as typeof fetch);

    await expect(client.listWorkflowRuns('TUMOS/Publisher-')).rejects.toThrow(
      'GitHub API request failed with HTTP 403.',
    );
    await expect(client.listWorkflowRuns('TUMOS/Publisher-')).rejects.not.toThrow(
      'private diagnostic',
    );
  });

  it('returns workflow run snapshots from the Actions collection', async () => {
    const fetchMock = vi.fn(async () => response({
      workflow_runs: [{ id: 7, name: 'CI', status: 'completed', conclusion: 'success' }],
    }));
    const client = new GitHubApiClient(async () => 'test-token', fetchMock as unknown as typeof fetch);

    const runs = await client.listWorkflowRuns('TUMOS/Publisher-');

    expect(runs).toHaveLength(1);
    expect(runs[0].conclusion).toBe('success');
  });
});

import { describe, expect, it } from 'vitest';
import { CreatingJApiClient } from '../src/api/client.js';
import { AuthManager, SecretStore } from '../src/auth/auth-manager.js';
import { RemoteTasksController } from '../src/remote/remote-tasks-controller.js';
import { HostToWebviewMessage } from '../src/shared/api-v1.js';
import { ChatController } from '../src/views/chat-controller.js';

class MemorySecretStore implements SecretStore {
  private readonly map = new Map<string, string>();
  async get(key: string): Promise<string | undefined> {
    return this.map.get(key);
  }
  async store(key: string, value: string): Promise<void> {
    this.map.set(key, value);
  }
  async delete(key: string): Promise<void> {
    this.map.delete(key);
  }
}

describe('creatingj-vscode F6 remote tasks & approvals', () => {
  it('lists remote tasks, inspects details, and approves pending tool approval', async () => {
    const secrets = new MemorySecretStore();
    await secrets.store(
      'creatingj.session.v1',
      JSON.stringify({
        accessToken: 'tok-ok',
        accessTokenExpiresAt: new Date(Date.now() + 900_000).toISOString(),
        user: {
          id: 'u1',
          email: 'dev@creatingj.local',
          displayName: 'Dev',
          status: 'ACTIVE',
          roles: ['MEMBER'],
        },
      }),
    );

    let approved = false;
    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.endsWith('/api/v1/auth/me')) {
        return new Response(
          JSON.stringify({
            id: 'u1',
            email: 'dev@creatingj.local',
            displayName: 'Dev',
            status: 'ACTIVE',
            roles: ['MEMBER'],
          }),
          { status: 200 },
        );
      }
      if (url.includes('/api/v1/tasks?limit=')) {
        return new Response(
          JSON.stringify({
            items: [
              {
                id: 't1',
                projectId: 'p1',
                deviceId: 'd1',
                title: 'Executar testes',
                instruction: 'tests.run cargo test',
                status: approved ? 'RUNNING' : 'WAITING_APPROVAL',
                createdAt: '2026-11-28T00:00:00Z',
                updatedAt: '2026-11-28T00:00:00Z',
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.endsWith('/api/v1/tasks/t1/approvals/ap1/decision')) {
        expect(init?.method).toBe('POST');
        approved = true;
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      if (url.endsWith('/api/v1/tasks/t1')) {
        return new Response(
          JSON.stringify({
            task: {
              id: 't1',
              projectId: 'p1',
              deviceId: 'd1',
              title: 'Executar testes',
              instruction: 'tests.run cargo test',
              status: approved ? 'RUNNING' : 'WAITING_APPROVAL',
              createdAt: '2026-11-28T00:00:00Z',
              updatedAt: '2026-11-28T00:00:00Z',
            },
            events: [],
            approvals: [
              {
                id: 'ap1',
                taskId: 't1',
                toolName: 'RUN_COMMAND',
                commandText: 'cargo test',
                status: approved ? 'APPROVED' : 'PENDING',
                expiresAt: '2026-11-28T01:00:00Z',
                createdAt: '2026-11-28T00:00:00Z',
              },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response(null, { status: 404 });
    };

    const api = new CreatingJApiClient('http://127.0.0.1:8080', mockFetch);
    const auth = new AuthManager(secrets, api, 'http://localhost:4200');
    await auth.restoreSession();

    const emitted: HostToWebviewMessage[] = [];
    const chat = new ChatController(api, auth, () => true, (m) => emitted.push(m));
    const remote = new RemoteTasksController(api, auth, chat);

    await remote.refreshTasks();
    await remote.selectTask('t1');
    await remote.decideApproval('t1', 'ap1', 'APPROVE');

    const last = emitted[emitted.length - 1];
    expect(last?.type).toBe('state');
    if (last?.type === 'state') {
      expect(last.tasks[0]?.status).toBe('RUNNING');
      expect(last.activeTaskDetail?.approvals[0]?.status).toBe('APPROVED');
    }
  });
});

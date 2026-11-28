import { describe, expect, it } from 'vitest';
import { CreatingJApiClient } from '../src/api/client.js';
import { AuthManager, SecretStore } from '../src/auth/auth-manager.js';
import { HostToWebviewMessage } from '../src/shared/api-v1.js';
import { parseSafeMarkdown } from '../src/shared/safe-markdown.js';
import { ChatController } from '../src/views/chat-controller.js';

class MemorySecretStore implements SecretStore {
  private readonly storeMap = new Map<string, string>();
  async get(key: string): Promise<string | undefined> {
    return this.storeMap.get(key);
  }
  async store(key: string, value: string): Promise<void> {
    this.storeMap.set(key, value);
  }
  async delete(key: string): Promise<void> {
    this.storeMap.delete(key);
  }
}

describe('creatingj-vscode F2 chat streaming & anti-XSS markdown', () => {
  it('parses markdown blocks while keeping raw HTML/XSS payloads as inert text', () => {
    const blocks = parseSafeMarkdown(
      '## Plano\n- Item **seguro** com `codigo`\n```ts\nconst ok = true;\n```\n<script>alert(1)</script>',
    );
    expect(blocks.map((b) => b.kind)).toEqual(['heading', 'list', 'code', 'paragraph']);
    const last = blocks[3];
    expect(last.kind).toBe('paragraph');
    if (last.kind === 'paragraph') {
      expect(last.segments[0]).toEqual({ kind: 'text', text: '<script>alert(1)</script>' });
    }
  });

  it('creates conversation, streams SSE deltas, and reconciles history without duplicates', async () => {
    const secrets = new MemorySecretStore();
    await secrets.store(
      'creatingj.session.v1',
      JSON.stringify({
        accessToken: 'tok-valid',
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

    const mockFetch: typeof fetch = async (input) => {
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
      if (url.endsWith('/api/v1/conversations')) {
        return new Response(
          JSON.stringify({
            id: 'c1',
            title: 'Oi',
            createdAt: '2026-11-28T00:00:00Z',
            updatedAt: '2026-11-28T00:00:00Z',
          }),
          { status: 201 },
        );
      }
      if (url.endsWith('/api/v1/conversations/c1/messages/stream')) {
        const sse = [
          'event: generation.started\ndata: {"generationId":"g1","status":"STARTED"}\n\n',
          'event: generation.delta\ndata: {"generationId":"g1","status":"DELTA","delta":"Olá "}\n\n',
          'event: generation.delta\ndata: {"generationId":"g1","status":"DELTA","delta":"CreatingJ!"}\n\n',
          'event: generation.completed\ndata: {"generationId":"g1","status":"COMPLETED"}\n\n',
        ].join('');
        return new Response(sse, {
          status: 200,
          headers: { 'content-type': 'text/event-stream' },
        });
      }
      if (url.endsWith('/api/v1/conversations/c1')) {
        return new Response(
          JSON.stringify({
            conversation: {
              id: 'c1',
              title: 'Oi',
              createdAt: '2026-11-28T00:00:00Z',
              updatedAt: '2026-11-28T00:00:01Z',
            },
            messages: [
              {
                id: 'm1',
                role: 'USER',
                content: 'Oi',
                sequenceNum: 1,
                createdAt: '2026-11-28T00:00:00Z',
              },
              {
                id: 'm2',
                role: 'ASSISTANT',
                content: 'Olá CreatingJ!',
                sequenceNum: 2,
                createdAt: '2026-11-28T00:00:01Z',
              },
            ],
            generations: [],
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
    const controller = new ChatController(api, auth, () => true, (m) => emitted.push(m));
    await controller.sendMessage('Oi');

    const last = emitted[emitted.length - 1];
    expect(last?.type).toBe('state');
    if (last?.type === 'state') {
      expect(last.messages.length).toBe(2);
      expect(last.messages[1].content).toBe('Olá CreatingJ!');
      expect(last.streamingText).toBe('');
      expect(last.streamState).toBe('completed');
    }
  });
});

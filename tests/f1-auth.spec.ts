import { describe, expect, it } from 'vitest';
import { CreatingJApiClient } from '../src/api/client.js';
import { AuthManager, SecretStore } from '../src/auth/auth-manager.js';
import {
  buildPkceAuthorizeUrl,
  generatePkceChallenge,
  startPkceLoopbackServer,
} from '../src/auth/pkce.js';

class MemorySecretStore implements SecretStore {
  readonly data = new Map<string, string>();
  async get(key: string): Promise<string | undefined> {
    return this.data.get(key);
  }
  async store(key: string, value: string): Promise<void> {
    this.data.set(key, value);
  }
  async delete(key: string): Promise<void> {
    this.data.delete(key);
  }
}

describe('creatingj-vscode F1 auth & PKCE', () => {
  it('generates S256 PKCE challenge and validates loopback callback state', async () => {
    const pkce = generatePkceChallenge();
    expect(pkce.codeChallengeMethod).toBe('S256');
    expect(pkce.codeVerifier.length).toBeGreaterThanOrEqual(43);

    const server = await startPkceLoopbackServer(pkce.state, 5000);
    const authorizeUrl = buildPkceAuthorizeUrl(
      'http://localhost:4200',
      'creatingj-vscode',
      server.redirectUri,
      pkce,
    );
    expect(authorizeUrl).toContain('/auth/pkce');
    expect(authorizeUrl).toContain('code_challenge_method=S256');

    const waitPromise = server.waitForCallback();
    const res = await fetch(`${server.redirectUri}?code=code_ok&state=${pkce.state}`);
    expect(res.status).toBe(200);
    const result = await waitPromise;
    expect(result).toEqual({ code: 'code_ok', state: pkce.state });
  });

  it('rejects callback with mismatched state to prevent CSRF', async () => {
    const server = await startPkceLoopbackServer('expected-state-123', 5000);
    const waitAssert = expect(server.waitForCallback()).rejects.toThrow(/state/i);
    const res = await fetch(`${server.redirectUri}?code=code_ok&state=wrong-state`);
    expect(res.status).toBe(400);
    await waitAssert;
  });

  it('refreshes expired session on 401 and clears SecretStorage on logout', async () => {
    const secrets = new MemorySecretStore();
    let meCalls = 0;
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.endsWith('/api/v1/auth/me')) {
        meCalls++;
        if (meCalls === 1) {
          return new Response(JSON.stringify({ status: 401, detail: 'Expired' }), { status: 401 });
        }
        return new Response(
          JSON.stringify({
            id: 'u1',
            email: 'admin@creatingj.local',
            displayName: 'Joao Admin',
            status: 'ACTIVE',
            roles: ['ADMIN'],
          }),
          { status: 200 },
        );
      }
      if (url.endsWith('/api/v1/auth/token/refresh')) {
        return new Response(
          JSON.stringify({
            accessToken: 'new-access-tok',
            tokenType: 'Bearer',
            accessTokenExpiresAt: new Date(Date.now() + 900_000).toISOString(),
            refreshToken: 'new-refresh-tok',
            refreshTokenExpiresAt: new Date(Date.now() + 86_400_000).toISOString(),
            userId: 'u1',
            email: 'admin@creatingj.local',
            roles: ['ADMIN'],
          }),
          { status: 200 },
        );
      }
      if (url.endsWith('/api/v1/auth/logout')) {
        return new Response(null, { status: 204 });
      }
      return new Response(null, { status: 404 });
    };

    const api = new CreatingJApiClient('http://127.0.0.1:8080', mockFetch);
    await secrets.store(
      'creatingj.session.v1',
      JSON.stringify({
        accessToken: 'old-expired-tok',
        refreshToken: 'valid-refresh-tok',
        accessTokenExpiresAt: new Date(Date.now() - 10_000).toISOString(),
        user: {
          id: 'u1',
          email: 'admin@creatingj.local',
          displayName: 'Joao Admin',
          status: 'ACTIVE',
          roles: ['ADMIN'],
        },
      }),
    );

    const auth = new AuthManager(secrets, api, 'http://localhost:4200');
    const restored = await auth.restoreSession();
    expect(restored?.email).toBe('admin@creatingj.local');
    expect(await auth.getValidAccessToken()).toBe('new-access-tok');

    await auth.logout();
    expect(auth.isAuthenticated).toBe(false);
    expect(secrets.data.size).toBe(0);
  });
});

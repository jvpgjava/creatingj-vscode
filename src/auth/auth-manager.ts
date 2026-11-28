import { CreatingJApiClient, CreatingJApiError } from '../api/client.js';
import { CurrentUserResponse } from '../shared/api-v1.js';
import {
  buildPkceAuthorizeUrl,
  generatePkceChallenge,
  startPkceLoopbackServer,
} from './pkce.js';

export const VSCODE_PKCE_CLIENT_ID = 'creatingj-vscode';
const SESSION_SECRET_KEY = 'creatingj.session.v1';

export interface SecretStore {
  get(key: string): PromiseLike<string | undefined>;
  store(key: string, value: string): PromiseLike<void>;
  delete(key: string): PromiseLike<void>;
}

export interface StoredSession {
  readonly accessToken: string;
  readonly refreshToken?: string;
  readonly accessTokenExpiresAt: string;
  readonly user: CurrentUserResponse;
}

export type AuthListener = (user: CurrentUserResponse | null) => void;

export class AuthManager {
  private session: StoredSession | null = null;
  private readonly listeners = new Set<AuthListener>();

  constructor(
    private readonly secrets: SecretStore,
    private readonly api: CreatingJApiClient,
    private readonly webAppUrl: string,
  ) {}

  onDidChange(listener: AuthListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  get currentUser(): CurrentUserResponse | null {
    return this.session?.user ?? null;
  }

  get isAuthenticated(): boolean {
    return this.session !== null;
  }

  async restoreSession(): Promise<CurrentUserResponse | null> {
    const raw = await this.secrets.get(SESSION_SECRET_KEY);
    if (!raw) {
      this.setSession(null);
      return null;
    }

    try {
      const parsed = JSON.parse(raw) as StoredSession;
      if (!parsed.accessToken || !parsed.user?.id) {
        await this.clearLocalSession();
        return null;
      }
      this.session = parsed;
      const verified = await this.verifyOrRefresh();
      return verified;
    } catch {
      await this.clearLocalSession();
      return null;
    }
  }

  async loginWithBrowser(openExternal: (url: string) => PromiseLike<boolean>): Promise<CurrentUserResponse> {
    const challenge = generatePkceChallenge();
    const loopback = await startPkceLoopbackServer(challenge.state);
    try {
      const authorizeUrl = buildPkceAuthorizeUrl(
        this.webAppUrl,
        VSCODE_PKCE_CLIENT_ID,
        loopback.redirectUri,
        challenge,
      );
      const opened = await openExternal(authorizeUrl);
      if (!opened) {
        loopback.close();
        throw new Error('Não foi possível abrir o navegador para autenticação CreatingJ.');
      }

      const callback = await loopback.waitForCallback();
      const pair = await this.api.exchangePkceToken({
        code: callback.code,
        clientId: VSCODE_PKCE_CLIENT_ID,
        redirectUri: loopback.redirectUri,
        codeVerifier: challenge.codeVerifier,
      });

      const user = await this.api.me(pair.accessToken);
      const next: StoredSession = {
        accessToken: pair.accessToken,
        refreshToken: pair.refreshToken,
        accessTokenExpiresAt: pair.accessTokenExpiresAt,
        user,
      };
      await this.persistSession(next);
      return user;
    } catch (err) {
      loopback.close();
      throw err;
    }
  }

  async getValidAccessToken(): Promise<string> {
    if (!this.session) {
      throw new CreatingJApiError(401, 'AUTH_REQUIRED', 'Faça login no CreatingJ para continuar.');
    }

    const expiresMs = Date.parse(this.session.accessTokenExpiresAt);
    const expiringSoon = Number.isFinite(expiresMs) && expiresMs - Date.now() < 30_000;
    if (!expiringSoon) {
      return this.session.accessToken;
    }

    const refreshed = await this.tryRefreshToken();
    if (!refreshed) {
      await this.clearLocalSession();
      throw new CreatingJApiError(401, 'AUTH_EXPIRED', 'Sessão expirada. Entre novamente.');
    }
    return refreshed.accessToken;
  }

  async withAuthRetry<T>(operation: (accessToken: string) => Promise<T>): Promise<T> {
    const token = await this.getValidAccessToken();
    try {
      return await operation(token);
    } catch (err) {
      if (err instanceof CreatingJApiError && err.status === 401) {
        const refreshed = await this.tryRefreshToken();
        if (refreshed) {
          return operation(refreshed.accessToken);
        }
        await this.clearLocalSession();
      }
      throw err;
    }
  }

  async logout(): Promise<void> {
    const token = this.session?.accessToken;
    await this.clearLocalSession();
    if (token) {
      try {
        await this.api.logout(token);
      } catch {
        // session may already be expired or revoked
      }
    }
  }

  private async verifyOrRefresh(): Promise<CurrentUserResponse | null> {
    if (!this.session) {
      return null;
    }
    try {
      const user = await this.api.me(this.session.accessToken);
      const updated: StoredSession = { ...this.session, user };
      await this.persistSession(updated);
      return user;
    } catch (err) {
      if (err instanceof CreatingJApiError && err.status === 401) {
        const refreshed = await this.tryRefreshToken();
        if (refreshed) {
          return refreshed.user;
        }
      }
      await this.clearLocalSession();
      return null;
    }
  }

  private async tryRefreshToken(): Promise<StoredSession | null> {
    const refreshToken = this.session?.refreshToken;
    if (!refreshToken) {
      return null;
    }
    try {
      const pair = await this.api.refreshToken(refreshToken);
      const user = await this.api.me(pair.accessToken);
      const updated: StoredSession = {
        accessToken: pair.accessToken,
        refreshToken: pair.refreshToken,
        accessTokenExpiresAt: pair.accessTokenExpiresAt,
        user,
      };
      await this.persistSession(updated);
      return updated;
    } catch {
      return null;
    }
  }

  private async persistSession(next: StoredSession): Promise<void> {
    await this.secrets.store(SESSION_SECRET_KEY, JSON.stringify(next));
    this.setSession(next);
  }

  private async clearLocalSession(): Promise<void> {
    await this.secrets.delete(SESSION_SECRET_KEY);
    this.setSession(null);
  }

  private setSession(next: StoredSession | null): void {
    this.session = next;
    const user = next?.user ?? null;
    for (const listener of this.listeners) {
      listener(user);
    }
  }
}

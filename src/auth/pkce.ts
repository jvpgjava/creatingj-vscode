import { createHash, randomBytes } from 'node:crypto';
import * as http from 'node:http';
import { AddressInfo } from 'node:net';

export interface PkceChallenge {
  readonly codeVerifier: string;
  readonly codeChallenge: string;
  readonly codeChallengeMethod: 'S256';
  readonly state: string;
}

export interface PkceCallbackResult {
  readonly code: string;
  readonly state: string;
}

export interface PkceLoopbackHandle {
  readonly redirectUri: string;
  readonly waitForCallback: () => Promise<PkceCallbackResult>;
  readonly close: () => void;
}

export function generatePkceChallenge(): PkceChallenge {
  const codeVerifier = randomBytes(48).toString('base64url');
  const state = randomBytes(24).toString('base64url');
  const codeChallenge = createHash('sha256').update(codeVerifier, 'utf8').digest('base64url');

  return {
    codeVerifier,
    codeChallenge,
    codeChallengeMethod: 'S256',
    state,
  };
}

export function buildPkceAuthorizeUrl(
  webAppUrl: string,
  clientId: string,
  redirectUri: string,
  challenge: PkceChallenge,
): string {
  const base = new URL(webAppUrl.trim().replace(/\/+$/, ''));
  const host = base.hostname.toLowerCase();
  const isLoopback = host === 'localhost' || host === '127.0.0.1' || host === '::1';
  if (base.protocol !== 'https:' && !(base.protocol === 'http:' && isLoopback)) {
    throw new Error('URL do CreatingJ Web exige HTTPS fora de loopback local.');
  }

  const target = new URL('/auth/pkce', base);
  target.searchParams.set('client_id', clientId);
  target.searchParams.set('redirect_uri', redirectUri);
  target.searchParams.set('code_challenge', challenge.codeChallenge);
  target.searchParams.set('code_challenge_method', challenge.codeChallengeMethod);
  target.searchParams.set('state', challenge.state);
  return target.toString();
}

export async function startPkceLoopbackServer(
  expectedState: string,
  timeoutMs = 180_000,
): Promise<PkceLoopbackHandle> {
  let resolvePromise!: (result: PkceCallbackResult) => void;
  let rejectPromise!: (err: Error) => void;
  let settled = false;

  const callbackPromise = new Promise<PkceCallbackResult>((resolve, reject) => {
    resolvePromise = resolve;
    rejectPromise = reject;
  });

  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
    if (reqUrl.pathname !== '/callback') {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }

    const code = reqUrl.searchParams.get('code')?.trim() ?? '';
    const state = reqUrl.searchParams.get('state')?.trim() ?? '';

    if (!code || !state || state !== expectedState) {
      res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(
        '<!doctype html><html lang="pt-BR"><body><h2>Autenticação inválida</h2><p>Parâmetro state divergente ou código ausente.</p></body></html>',
      );
      if (!settled) {
        settled = true;
        cleanup();
        rejectPromise(new Error('Callback PKCE rejeitado: state divergente ou código ausente.'));
      }
      return;
    }

    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(
      '<!doctype html><html lang="pt-BR"><body><h2>CreatingJ Code autenticado</h2><p>Você já pode fechar esta aba e voltar ao editor.</p></body></html>',
    );
    if (!settled) {
      settled = true;
      cleanup();
      resolvePromise({ code, state });
    }
  });

  const timer = setTimeout(() => {
    if (!settled) {
      settled = true;
      cleanup();
      rejectPromise(new Error('Tempo limite excedido aguardando retorno do login no navegador.'));
    }
  }, timeoutMs);

  const cleanup = (): void => {
    clearTimeout(timer);
    server.close();
  };

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });

  const address = server.address() as AddressInfo;
  const redirectUri = `http://127.0.0.1:${address.port}/callback`;

  return {
    redirectUri,
    waitForCallback: () => callbackPromise,
    close: () => {
      if (!settled) {
        settled = true;
        cleanup();
        rejectPromise(new Error('Autenticação cancelada.'));
      }
    },
  };
}

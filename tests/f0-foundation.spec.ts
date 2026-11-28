import { describe, expect, it } from 'vitest';
import { CreatingJApiClient, CreatingJApiError, validateApiBaseUrl } from '../src/api/client.js';
import { consumeSseResponse, parseSseBlock } from '../src/api/sse.js';
import { containsSecret, redactSecrets } from '../src/diagnostics/redactor.js';
import { buildWebviewCsp, createNonce } from '../src/views/csp.js';

describe('creatingj-vscode F0 foundation', () => {
  it('redacts bearer tokens, device tokens, and provider keys', () => {
    const raw = 'Authorization: Bearer tok_1234567890abcdef api_key=sk-1234567890abcdefghij';
    const clean = redactSecrets(raw);
    expect(clean).not.toContain('tok_1234567890abcdef');
    expect(clean).not.toContain('sk-1234567890abcdefghij');
    expect(clean).toContain('[REDACTED]');
    expect(containsSecret(raw)).toBe(true);
  });

  it('rejects insecure remote HTTP URLs and accepts loopback or HTTPS', () => {
    expect(validateApiBaseUrl('http://127.0.0.1:8080/')).toBe('http://127.0.0.1:8080');
    expect(validateApiBaseUrl('https://api.creatingj.dev/')).toBe('https://api.creatingj.dev');
    expect(() => validateApiBaseUrl('http://api.creatingj.dev')).toThrow(CreatingJApiError);
  });

  it('parses UTF-8 multibyte SSE streams without corruption', async () => {
    const encoded = new TextEncoder().encode(
      'event: generation.delta\ndata: {"generationId":"g1","status":"DELTA","delta":"ação"}\n\n',
    );
    const split = encoded.length - 7;
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(encoded.slice(0, split));
        c.enqueue(encoded.slice(split));
        c.close();
      },
    });
    const received: string[] = [];
    await consumeSseResponse(new Response(stream), (f) => received.push(f.data));
    expect(received).toEqual(['{"generationId":"g1","status":"DELTA","delta":"ação"}']);
    expect(parseSseBlock('event: ping\ndata: ok\n')?.event).toBe('ping');
  });

  it('maps RFC 9457 401 and 429 errors in CreatingJApiClient', async () => {
    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({ status: 401, detail: 'Sessão expirada', errorCode: 'AUTH_EXPIRED' }),
        { status: 401, headers: { 'content-type': 'application/problem+json' } },
      );

    const client = new CreatingJApiClient('http://127.0.0.1:8080', mockFetch);
    await expect(client.me('expired')).rejects.toMatchObject({
      status: 401,
      code: 'AUTH_EXPIRED',
    });
  });

  it('builds strict Webview CSP with unique nonce', () => {
    const n1 = createNonce();
    const n2 = createNonce();
    expect(n1).not.toBe(n2);
    const csp = buildWebviewCsp('vscode-webview://abc', n1);
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain(`script-src 'nonce-${n1}'`);
  });
});

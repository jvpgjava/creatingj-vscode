import { describe, expect, it } from 'vitest';
import {
  assertContextAllowed,
  isSensitiveFilePath,
  sanitizeAndBoundContext,
} from '../src/context/context-guard.js';

describe('creatingj-vscode F3 code context & Workspace Trust guards', () => {
  it('blocks sensitive files and allows .env.example', () => {
    expect(isSensitiveFilePath('.env')).toBe(true);
    expect(isSensitiveFilePath('backend/.env.production')).toBe(true);
    expect(isSensitiveFilePath('certs/server.pem')).toBe(true);
    expect(isSensitiveFilePath('.ssh/id_ed25519')).toBe(true);
    expect(isSensitiveFilePath('.env.example')).toBe(false);
    expect(isSensitiveFilePath('src/app.ts')).toBe(false);
  });

  it('denies context collection when Workspace Trust is false or path traverses out', () => {
    expect(() => assertContextAllowed('src/main.ts', false)).toThrow(/confiança/i);
    expect(() => assertContextAllowed('../outside.ts', true)).toThrow(/fora do escopo/i);
    expect(() => assertContextAllowed('.env', true)).toThrow(/sensível/i);
    expect(() => assertContextAllowed('src/main.ts', true)).not.toThrow();
  });

  it('redacts embedded secrets and truncates content beyond maxBytes', () => {
    const raw = `const token = "Bearer super_secret_token_999999";\n${'a'.repeat(500)}`;
    const result = sanitizeAndBoundContext(raw, 120);
    expect(result.truncated).toBe(true);
    expect(result.content).not.toContain('super_secret_token_999999');
    expect(result.content).toContain('[REDACTED]');
    expect(result.content).toContain('truncado');
  });
});

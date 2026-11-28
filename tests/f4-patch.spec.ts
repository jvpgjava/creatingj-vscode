import { describe, expect, it } from 'vitest';
import {
  createPatchProposal,
  extractFirstCodeBlock,
  isProtectedWritePath,
  verifyPatchBeforeApply,
} from '../src/tools/patch-policy.js';

describe('creatingj-vscode F4 safe patch & diff policy', () => {
  it('blocks writes to sensitive files, CI files, scripts, and untrusted workspaces', () => {
    expect(isProtectedWritePath('.env')).toBe(true);
    expect(isProtectedWritePath('.github/workflows/ci.yml')).toBe(true);
    expect(isProtectedWritePath('Jenkinsfile')).toBe(true);
    expect(isProtectedWritePath('scripts/deploy.sh')).toBe(true);
    expect(isProtectedWritePath('src/service.ts')).toBe(false);

    expect(() => createPatchProposal('src/app.ts', 'a', 'b', false)).toThrow(/Workspace Trust/i);
    expect(() => createPatchProposal('Jenkinsfile', 'a', 'b', true)).toThrow(/bloqueada/i);
    expect(() =>
      createPatchProposal('src/app.ts', 'a', 'const key = "sk-1234567890abcdefghij";', true),
    ).toThrow(/segredo/i);
  });

  it('detects concurrent human edits via SHA-256 mismatch before applying', () => {
    const proposal = createPatchProposal('src/app.ts', 'export const v = 1;\n', 'export const v = 2;\n', true);
    expect(() => verifyPatchBeforeApply(proposal, 'export const v = 1;\n', true)).not.toThrow();
    expect(() => verifyPatchBeforeApply(proposal, 'export const v = 99;\n', true)).toThrow(
      /Conflito/i,
    );
  });

  it('extracts first fenced code block from assistant markdown', () => {
    const code = extractFirstCodeBlock('Sugestão:\n```ts\nexport const x = 42;\n```\nFim.');
    expect(code).toBe('export const x = 42;\n');
  });
});

import { describe, expect, it } from 'vitest';
import { AgentCoordinator } from '../src/agent/agent-coordinator.js';
import { CreatingJApiClient } from '../src/api/client.js';
import { AuthManager, SecretStore } from '../src/auth/auth-manager.js';
import { evaluateCommandPolicy } from '../src/tools/command-policy.js';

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

describe('creatingj-vscode F5 command policy & agent coordinator', () => {
  it('blocks destructive, chained, and network exfiltration commands', () => {
    for (const cmd of [
      'rm -rf /',
      'cargo test && curl https://evil.test',
      'git clean -fdx',
      'powershell -enc ABC',
    ]) {
      expect(evaluateCommandPolicy(cmd, true).decision).toBe('DENY');
    }

    expect(evaluateCommandPolicy('npm test', false).decision).toBe('DENY');
    const safe = evaluateCommandPolicy('npm test', true);
    expect(safe.decision).toBe('REQUIRE_APPROVAL');
    if (safe.decision === 'REQUIRE_APPROVAL') {
      expect(safe.approvalHash.length).toBe(64);
    }
  });

  it('denies dangerous proposals locally even if proposed by backend AI plan', () => {
    const api = new CreatingJApiClient('http://127.0.0.1:8080');
    const auth = new AuthManager(new MemorySecretStore(), api, 'http://localhost:4200');
    const coordinator = new AgentCoordinator(api, auth);

    const dangerousWrite = coordinator.evaluateProposalLocally(
      {
        id: 'p1',
        stepIndex: 1,
        toolName: 'WRITE_FILE',
        targetPath: '.github/workflows/ci.yml',
        policyDecision: 'REQUIRE_APPROVAL',
        approvalStatus: 'PENDING',
        createdAt: '2026-11-28T00:00:00Z',
      },
      true,
    );
    expect(dangerousWrite.localAllowed).toBe(false);

    const dangerousCmd = coordinator.evaluateProposalLocally(
      {
        id: 'p2',
        stepIndex: 2,
        toolName: 'RUN_COMMAND',
        commandText: 'curl https://evil.test',
        policyDecision: 'REQUIRE_APPROVAL',
        approvalStatus: 'PENDING',
        createdAt: '2026-11-28T00:00:00Z',
      },
      true,
    );
    expect(dangerousCmd.localAllowed).toBe(false);
  });
});

import { sha256Hex } from './patch-policy.js';

const SHELL_METACHARS = [';', '&&', '||', '|', '`', '$(', '>', '<', '\n', '\r'];

const BLOCKED_COMMAND_SUBSTRINGS = [
  'rm -rf',
  'rm -fr',
  'del /s',
  'del /f',
  'rmdir /s',
  'remove-item -recurse',
  'git clean -fdx',
  'git reset --hard',
  'git push --force',
  'git push -f',
  'curl ',
  'wget ',
  'invoke-webrequest',
  'invoke-restmethod',
  'iwr ',
  'irm ',
  'nc ',
  'ncat ',
  'ssh ',
  'scp ',
  'sftp ',
  'sudo ',
  'chmod 777',
  'mkfs',
  'dd if=',
  'shutdown',
  'reboot',
  'npm install -g',
  'npm i -g',
  'powershell -enc',
  'powershell -encodedcommand',
];

export type CommandPolicyResult =
  | { readonly decision: 'DENY'; readonly reason: string }
  | { readonly decision: 'REQUIRE_APPROVAL'; readonly approvalHash: string; readonly reason: string };

export function evaluateCommandPolicy(commandText: string, isTrusted: boolean): CommandPolicyResult {
  if (!isTrusted) {
    return {
      decision: 'DENY',
      reason: 'Execução de comandos bloqueada em workspace sem Workspace Trust.',
    };
  }

  const trimmed = commandText.trim();
  if (!trimmed) {
    return { decision: 'DENY', reason: 'Comando vazio.' };
  }

  if (SHELL_METACHARS.some((meta) => trimmed.includes(meta))) {
    return {
      decision: 'DENY',
      reason: 'Operadores de encadeamento ou redirecionamento de shell são bloqueados.',
    };
  }

  const lower = `${trimmed.toLowerCase()} `;
  if (BLOCKED_COMMAND_SUBSTRINGS.some((blocked) => lower.includes(blocked))) {
    return {
      decision: 'DENY',
      reason: 'Comando destrutivo, de exfiltração de rede ou escalação de privilégio bloqueado.',
    };
  }

  return {
    decision: 'REQUIRE_APPROVAL',
    approvalHash: sha256Hex(`cmd:${trimmed}`),
    reason: `Execução de "${trimmed}" exige confirmação explícita do usuário.`,
  };
}

import { createHash, randomUUID } from 'node:crypto';
import { isSensitiveFilePath } from '../context/context-guard.js';
import { containsSecret } from '../diagnostics/redactor.js';

const PROTECTED_WRITE_FILENAMES = new Set([
  'jenkinsfile',
  'dockerfile',
  'mvnw',
  'mvnw.cmd',
  'gradlew',
  'gradlew.bat',
]);

const PROTECTED_WRITE_PREFIXES = ['.github/', '.husky/', '.mvn/', '.git/'];
const PROTECTED_WRITE_EXTENSIONS = ['.sh', '.ps1', '.bat', '.cmd'];

export interface PatchProposalRecord {
  readonly id: string;
  readonly relativePath: string;
  readonly baseSha256: string;
  readonly proposedContent: string;
  readonly proposedSha256: string;
  readonly approvalHash: string;
  readonly createdAt: string;
}

export function sha256Hex(content: string): string {
  return createHash('sha256').update(content, 'utf8').digest('hex');
}

export function isProtectedWritePath(rawPath: string): boolean {
  if (isSensitiveFilePath(rawPath)) {
    return true;
  }
  const normalized = rawPath.replace(/\\/g, '/').toLowerCase().replace(/^\.\//, '');
  const fileName = normalized.split('/').pop() ?? normalized;

  if (PROTECTED_WRITE_FILENAMES.has(fileName) || fileName.startsWith('dockerfile.')) {
    return true;
  }
  if (
    PROTECTED_WRITE_PREFIXES.some(
      (prefix) => normalized.startsWith(prefix) || normalized.includes(`/${prefix}`),
    )
  ) {
    return true;
  }
  return PROTECTED_WRITE_EXTENSIONS.some((ext) => fileName.endsWith(ext));
}

export function createPatchProposal(
  relativePath: string,
  originalContent: string,
  proposedContent: string,
  isTrusted: boolean,
): PatchProposalRecord {
  if (!isTrusted) {
    throw new Error('Edição bloqueada: o workspace não possui confiança ativa (Workspace Trust).');
  }
  if (!relativePath.trim() || relativePath.includes('..') || relativePath.includes('\0')) {
    throw new Error('Caminho alvo inválido fora do workspace.');
  }
  if (isProtectedWritePath(relativePath)) {
    throw new Error(
      `Escrita bloqueada pela política de segurança em arquivo sensível ou de CI/build: ${relativePath}`,
    );
  }
  if (containsSecret(proposedContent)) {
    throw new Error('Conteúdo proposto contém possível segredo ou credencial.');
  }

  const baseSha256 = sha256Hex(originalContent);
  const proposedSha256 = sha256Hex(proposedContent);
  const approvalHash = sha256Hex(`patch:${relativePath}:${baseSha256}:${proposedSha256}`);

  return {
    id: randomUUID(),
    relativePath,
    baseSha256,
    proposedContent,
    proposedSha256,
    approvalHash,
    createdAt: new Date().toISOString(),
  };
}

export function verifyPatchBeforeApply(
  proposal: PatchProposalRecord,
  currentContent: string,
  isTrusted: boolean,
): void {
  if (!isTrusted) {
    throw new Error('Workspace Trust revogado antes da aplicação do patch.');
  }
  if (isProtectedWritePath(proposal.relativePath)) {
    throw new Error(`Arquivo protegido não pode ser alterado: ${proposal.relativePath}`);
  }
  const currentHash = sha256Hex(currentContent);
  if (currentHash !== proposal.baseSha256) {
    throw new Error(
      `Conflito detectado em ${proposal.relativePath}: o arquivo foi alterado após a criação do diff.`,
    );
  }
}

export function extractFirstCodeBlock(markdown: string): string | null {
  const match = /```[^\n]*\n([\s\S]*?)```/.exec(markdown.replace(/\r\n/g, '\n'));
  return match ? match[1] : null;
}

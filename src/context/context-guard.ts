import { redactSecrets } from '../diagnostics/redactor.js';

const SENSITIVE_FILENAMES = new Set([
  '.env',
  'id_rsa',
  'id_ed25519',
  'id_ecdsa',
  'id_dsa',
  'credentials.json',
  'service-account.json',
  'keystore.jks',
  'truststore.jks',
  '.npmrc',
  '.pypirc',
  '.netrc',
]);

const SENSITIVE_EXTENSIONS = ['.pem', '.key', '.p12', '.pfx', '.jks', '.kdbx'];
const SENSITIVE_SEGMENTS = ['.ssh/', '.aws/', '.gnupg/', '.git/config', '.kube/'];

export function isSensitiveFilePath(rawPath: string): boolean {
  const normalized = rawPath.replace(/\\/g, '/').toLowerCase();
  const fileName = normalized.split('/').pop() ?? normalized;

  if (
    fileName === '.env.example' ||
    fileName === '.env.sample' ||
    fileName === '.env.template'
  ) {
    return false;
  }
  if (fileName === '.env' || fileName.startsWith('.env.')) {
    return true;
  }
  if (SENSITIVE_FILENAMES.has(fileName)) {
    return true;
  }
  if (SENSITIVE_EXTENSIONS.some((ext) => fileName.endsWith(ext))) {
    return true;
  }
  return SENSITIVE_SEGMENTS.some((seg) => normalized.includes(seg));
}

export interface BoundedContextResult {
  readonly content: string;
  readonly bytes: number;
  readonly truncated: boolean;
}

export function sanitizeAndBoundContext(rawContent: string, maxBytes: number): BoundedContextResult {
  const redacted = redactSecrets(rawContent);
  const encoded = Buffer.from(redacted, 'utf8');
  if (encoded.byteLength <= maxBytes) {
    return {
      content: redacted,
      bytes: encoded.byteLength,
      truncated: false,
    };
  }
  const sliced = encoded.subarray(0, maxBytes).toString('utf8');
  const content = `${sliced}\n... [truncado no limite de ${maxBytes} bytes]`;
  return {
    content,
    bytes: Buffer.byteLength(content, 'utf8'),
    truncated: true,
  };
}

export function assertContextAllowed(relativePath: string, isTrusted: boolean): void {
  if (!isTrusted) {
    throw new Error(
      'Workspace sem confiança ativa (Restricted Mode). Conceda confiança ao workspace antes de enviar arquivos.',
    );
  }
  if (relativePath.includes('..') || relativePath.includes('\0')) {
    throw new Error('Caminho inválido fora do escopo do workspace.');
  }
  if (isSensitiveFilePath(relativePath)) {
    throw new Error(`Envio bloqueado por política de privacidade para arquivo sensível: ${relativePath}`);
  }
}

const SECRET_PATTERNS: readonly RegExp[] = [
  /(authorization\s*:\s*bearer\s+)[A-Za-z0-9._\-~+/]+=*/gi,
  /(bearer\s+)[A-Za-z0-9._\-~+/]{12,}=*/gi,
  /(x-device-token\s*:\s*)[A-Za-z0-9._\-~+/]{8,}=*/gi,
  /((?:api[_-]?key|access[_-]?token|refresh[_-]?token|device[_-]?token|secret|password|passwd|token)\s*[:=]\s*['"]?)[^\s'",;]{6,}/gi,
  /\bcrj_[A-Za-z0-9_-]{12,}\b/g,
  /\bsk-[A-Za-z0-9_-]{16,}\b/g,
  /\bghp_[A-Za-z0-9]{20,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
];

export function redactSecrets(input: string): string {
  let output = input;
  for (const regex of SECRET_PATTERNS) {
    output = output.replace(regex, (full, prefix?: string) => {
      if (typeof prefix === 'string' && full.startsWith(prefix) && prefix.length < full.length) {
        return `${prefix}[REDACTED]`;
      }
      return '[REDACTED]';
    });
  }
  return output;
}

export function containsSecret(input: string): boolean {
  return SECRET_PATTERNS.some((regex) => {
    regex.lastIndex = 0;
    return regex.test(input);
  });
}

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('creatingj-vscode F7 release security audit', () => {
  it('exposes no provider API key settings in package.json', () => {
    const pkgRaw = readFileSync(resolve(process.cwd(), 'package.json'), 'utf8');
    const pkg = JSON.parse(pkgRaw) as {
      contributes?: { configuration?: { properties?: Record<string, unknown> } };
    };
    const propKeys = Object.keys(pkg.contributes?.configuration?.properties ?? {});
    for (const key of propKeys) {
      expect(key.toLowerCase()).not.toMatch(/apikey|api_key|secret|token|password|stac/);
    }
  });

  it('keeps webview source free of innerHTML and eval sinks', () => {
    const webviewSrc = readFileSync(resolve(process.cwd(), 'webview/src/main.ts'), 'utf8');
    expect(webviewSrc).not.toMatch(/\binnerHTML\b|\bouterHTML\b|\beval\s*\(|new Function/);
  });

  it('produces clean production bundles without leaked secrets or provider domains', () => {
    for (const file of ['dist/extension.js', 'dist/webview.js']) {
      const fullPath = resolve(process.cwd(), file);
      if (existsSync(fullPath)) {
        const content = readFileSync(fullPath, 'utf8');
        expect(content).not.toMatch(/STAC_API_KEY|CRJ_API_KEY|trystac\.com|sk-[A-Za-z0-9]{16,}/);
      }
    }
  });
});

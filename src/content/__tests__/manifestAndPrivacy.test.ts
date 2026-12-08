import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

describe('Phase 4 Manifest Permissions & No-Pre-Submit-Read Checks', () => {
  it('manifest.json has no host_permissions, unchanged permissions, and optional_host_permissions limited to 3 sites', () => {
    const manifestPath = path.resolve('public/manifest.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));

    expect(manifest.host_permissions).toBeUndefined();
    expect(manifest.permissions).toEqual(['storage', 'activeTab', 'scripting']);
    expect(manifest.optional_host_permissions).toEqual([
      'https://chatgpt.com/*',
      'https://claude.ai/*',
      'https://gemini.google.com/*',
    ]);
  });

  it('guard code never attaches input, keyup, or paste listeners to read composer text', () => {
    const guardFiles = [
      'src/content/guard/submitInterceptor.ts',
      'src/content/guard/banner.ts',
      'src/content/guard/messaging.ts',
      'src/content/guard/index.ts',
      'src/content/guard/debugLog.ts',
      'src/content/sites/adapters.ts',
    ];

    for (const rel of guardFiles) {
      const code = fs.readFileSync(path.resolve(rel), 'utf-8');
      expect(code).not.toMatch(/addEventListener\(\s*['"](?:input|keyup|paste)['"]/);
    }
  });

  it('dist/guard.js is a self-contained IIFE with no top-level import/export statements', () => {
    const guardPath = path.resolve('dist/guard.js');
    if (!fs.existsSync(guardPath)) return;
    const bundle = fs.readFileSync(guardPath, 'utf-8');
    expect(bundle).not.toMatch(/^\s*(?:import|export)\b/m);
  });
});

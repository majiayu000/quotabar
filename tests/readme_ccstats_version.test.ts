import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('README ccstats SDK version', () => {
  it('names the ccstats version that Cargo.toml depends on', () => {
    const manifest = readFileSync(new URL('../src-tauri/Cargo.toml', import.meta.url), 'utf8');
    const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
    const dependency = /^ccstats\s*=\s*(?:"|\{[^}\n]*\bversion\s*=\s*")([^"]+)"/m.exec(manifest)?.[1];
    const documented = /ccstats\s+(\S+)\s+SDK/.exec(readme)?.[1];
    expect(dependency).toBeDefined();
    expect(documented).toBe(dependency);
    const declaration = /^ccstats\s*=.*$/m.exec(manifest)![0];
    expect(declaration).not.toMatch(/\bpath\s*=/);
    if (/\bgit\s*=/.test(declaration)) {
      const revision = /\brev\s*=\s*"([0-9a-f]{40})"/.exec(declaration)?.[1];
      expect(revision).toBeDefined();
      expect(readme).toContain(`https://github.com/majiayu000/ccstats/commit/${revision}`);
    } else {
      expect(readme).toContain('crates.io');
    }
  });
});

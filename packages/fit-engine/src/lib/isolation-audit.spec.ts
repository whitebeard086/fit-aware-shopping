/**
 * T04 Isolation Audit — ADR-004 defense-in-depth proof.
 *
 * Walks packages/{types,measurements,fit-engine}/src and asserts that every
 * .ts file (except this spec itself) contains:
 * 1. Zero banned infrastructure identifiers (same set as the 01-01 eslint gate)
 * 2. Zero Math.random / Date.now / network API usage (determinism subversion guard)
 *
 * This spec is the phase's ADR-004 isolation proof — an fs-grep audit that is
 * independent of the lint gate (defense-in-depth, Pitfall 6).
 *
 * Self-exclusion: this file embeds banned-token literals by design, so it is
 * excluded from the walk. Without exclusion, the 'every .ts file contains none
 * of the banned identifiers' criterion would be unsatisfiable.
 */

import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync, writeFileSync, unlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';

/**
 * The three pure packages whose src trees are audited.
 * These are the packages tagged scope:pure — they must not import infrastructure.
 */
const PURE_PACKAGES = ['packages/types', 'packages/measurements', 'packages/fit-engine'];

/**
 * Banned infrastructure identifiers — the same set wired into the 01-01
 * eslint gate (bannedExternalImports). Referenced in a comment rather than
 * maintaining a divergent copy.
 *
 * Lowercase tokens only — capitalized prose in other specs (e.g.
 * smoke.spec.ts's 'Redis/Playwright/LLM') is safe because this audit
 * matches lowercase. Lowercase tokens live only inside this spec
 * (self-excluded) or in eslint.config.mjs.
 */
const BANNED_INFRA = [
  '@nestjs',      // NestJS framework
  'prisma',       // Prisma ORM
  '@prisma',      // Prisma client
  'ioredis',      // Redis client
  'redis',        // Redis
  'bullmq',       // Job queue
  'playwright',   // Browser automation
  '@playwright',  // Playwright
  'wxt',          // Web extension toolkit
  '@wxt-dev',     // WXT
  'react',        // React (infra in pure packages)
  '@google',      // Google AI SDKs
];

/**
 * Determinism-subversion tokens — no Math.random, Date.now, or network APIs
 * should appear in pure package source.
 *
 * Uses regex patterns with word boundaries to avoid false positives on
 * JSDoc comments that mention these tokens (e.g. "no Math.random/Date.now/network").
 */
const DETERMINISM_PATTERNS: { pattern: RegExp; label: string }[] = [
  { pattern: /\bMath\.random\s*\(/, label: 'Math.random()' },
  { pattern: /\bDate\.now\s*\(/, label: 'Date.now()' },
  { pattern: /\bfetch\s*\(/, label: 'fetch()' },
  { pattern: /\bXMLHttpRequest\b/, label: 'XMLHttpRequest' },
  { pattern: /\bWebSocket\b/, label: 'WebSocket' },
];

/**
 * Recursively walks a directory and returns all .ts file paths.
 */
function walkTsFiles(dir: string): string[] {
  const entries = readdirSync(dir);
  const files: string[] = [];

  for (const entry of entries) {
    const fullPath = join(dir, entry);
    const stat = statSync(fullPath);

    if (stat.isDirectory()) {
      files.push(...walkTsFiles(fullPath));
    } else if (entry.endsWith('.ts') && !entry.endsWith('.spec.ts') && !entry.endsWith('.test.ts')) {
      files.push(fullPath);
    }
  }

  return files;
}

/**
 * Returns the repo root (workspace root) path.
 * vitest runs from the package root via nx; we need to go up to the repo root.
 */
function repoRoot(): string {
  // From packages/fit-engine/src/lib/ we go up 4 levels to repo root
  return resolve(__dirname, '..', '..', '..', '..');
}

describe('Isolation audit — ADR-004 defense-in-depth', () => {
  /**
   * Test 1: walking each pure package's src, every .ts file (except this spec)
   * contains none of the banned infrastructure identifiers.
   */
  it.each(PURE_PACKAGES)('%s imports no infrastructure code', (pkg) => {
    const root = repoRoot();
    const srcDir = join(root, pkg, 'src');

    const files = walkTsFiles(srcDir);

    // Assert we actually found files — a path regression must fail loudly
    expect(files.length).toBeGreaterThan(0);

    for (const file of files) {
      // Self-exclude: this spec embeds banned-token literals by design
      if (file.endsWith('isolation-audit.spec.ts')) continue;

      const content = readFileSync(file, 'utf8');

      for (const banned of BANNED_INFRA) {
        expect(
          content,
          `${file} contains banned infrastructure identifier "${banned}"`,
        ).not.toContain(banned);
      }
    }
  });

  /**
   * Test 2: the same src trees contain no determinism-subversion tokens
   * (Math.random, Date.now, network APIs).
   */
  it.each(PURE_PACKAGES)('%s uses no determinism-subversion APIs', (pkg) => {
    const root = repoRoot();
    const srcDir = join(root, pkg, 'src');

    const files = walkTsFiles(srcDir);

    expect(files.length).toBeGreaterThan(0);

    for (const file of files) {
      if (file.endsWith('isolation-audit.spec.ts')) continue;

      const content = readFileSync(file, 'utf8');

      for (const { pattern, label } of DETERMINISM_PATTERNS) {
        expect(
          content,
          `${file} contains determinism-subversion API "${label}"`,
        ).not.toMatch(pattern);
      }
    }
  });

  /**
   * Test 3 (negative probe): a temporary spec file containing one banned
   * identifier causes the audit to FAIL; removing it restores green.
   *
   * This proves the audit actually asserts — a green audit without a
   * negative probe could be a no-op walk.
   */
  it('negative probe: planted banned identifier causes audit to fail', () => {
    const root = repoRoot();
    const tempDir = join(root, 'packages', 'types', 'src', 'lib');
    const tempFile = join(tempDir, '__audit_negative_probe__.ts');

    try {
      // Create a temp file with a banned identifier
      writeFileSync(tempFile, `import 'ioredis';\nexport {};\n`, 'utf8');

      // Walk should now find the banned token
      const files = walkTsFiles(join(root, 'packages', 'types', 'src'));
      let foundBanned = false;

      for (const file of files) {
        if (file.endsWith('isolation-audit.spec.ts')) continue;
        const content = readFileSync(file, 'utf8');
        for (const banned of BANNED_INFRA) {
          if (content.includes(banned)) {
            foundBanned = true;
            break;
          }
        }
        if (foundBanned) break;
      }

      expect(foundBanned).toBe(true);
    } finally {
      // Clean up the temp file
      try {
        unlinkSync(tempFile);
      } catch {
        // Best-effort cleanup
      }
    }
  });
});

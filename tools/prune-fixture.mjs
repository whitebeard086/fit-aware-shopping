#!/usr/bin/env node
/**
 * tools/prune-fixture.mjs — prune a raw HTML capture into a structural fixture (D-09/D-10).
 *
 * Dependency-free (node:fs / node:path only — M001: no scraping infra).
 *
 * Reads a raw marketplace page capture, keeps any `<script>` whose text assigns
 * `window.rawData=` (the state carrier the TemuAdapter reads via script
 * textContent — never eval), strips all other scripts, styles, iframes, images,
 * links, and HTML comments, then re-inserts the kept rawData scripts before
 * `</body>`. Everything else — DOM structure, class names, attributes the
 * adapters query — is preserved byte-for-byte.
 *
 *   node tools/prune-fixture.mjs <input.html> <output.html> [--slim]
 *
 * --slim   Strip the rawData JSON payload down to the keys the adapters read
 *          (store.goods, store.sku[], store.sizeGuide, store.skuControl).
 *          Default keeps the FULL rawData payload for ADR-009 raw-input-hash
 *          fidelity (R010). Also permits a DOM-only fixture with no rawData
 *          script at all (image-only / hidden-chart fixture variants).
 *
 * The pruned file begins with a FIXTURE HEADER placeholder the caller must
 * populate with the source goods_id, capture date, and prune date (provenance,
 * Pitfall 2: prevents silent stale-selector passes). The script inserts the
 * placeholder but does not auto-fill these values.
 *
 * Exits non-zero with a clear message if the input has no `window.rawData=`
 * script and `--slim` is not set.
 */

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

// ---------------------------------------------------------------------------
// Argument parsing
// ---------------------------------------------------------------------------
const args = process.argv.slice(2);
const slim = args.includes('--slim');
const positional = args.filter((a) => !a.startsWith('--'));

if (positional.length !== 2) {
  console.error(
    'usage: node tools/prune-fixture.mjs <input.html> <output.html> [--slim]',
  );
  console.error(
    '  --slim  strip rawData JSON to adapter-read keys (default keeps full rawData for ADR-009 fidelity)',
  );
  process.exit(2);
}

const [inputArg, outputArg] = positional;
const inputPath = resolve(inputArg);
const outputPath = resolve(outputArg);

// ---------------------------------------------------------------------------
// Fixture header placeholder (caller populates — provenance, Pitfall 2)
// ---------------------------------------------------------------------------
const FIXTURE_HEADER = `<!--
  FIXTURE HEADER — populate before committing (provenance, Pitfall 2):
  - source goods_id: <goods_id>
  - capture date:   <YYYY-MM-DD>
  - prune date:     <YYYY-MM-DD>
-->
`;

// RawData keys the adapters read (RESEARCH: store.goods, store.sku[],
// store.sizeGuide, store.skuControl). Slim mode keeps only these.
const RAW_DATA_KEEP_KEYS = ['goods', 'sku', 'sizeGuide', 'skuControl'];

/**
 * Brace-depth parser — keep in sync with packages/extraction/src/temu/raw-data.ts:findJsonEnd.
 * Canonical source: raw-data.ts (TypeScript). This is a plain-JS copy for the
 * dependency-free prune tool.
 *
 * Track brace depth from the first `{` at `start` to find the matching `}`,
 * handling string escapes so embedded braces don't confuse the matcher.
 * Returns the index of the matching `}` or -1 if unbalanced.
 *
 * @param {string} text
 * @param {number} start
 * @returns {number}
 */
function findJsonEnd(text, start) {
  let depth = 0;
  let inString = false;
  let escape = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (escape) { escape = false; continue; }
    if (ch === '\\') { escape = true; continue; }
    if (ch === '"') { inString = !inString; continue; }
    if (inString) continue;
    if (ch === '{') depth++;
    if (ch === '}') { depth--; if (depth === 0) return i; }
  }
  return -1;
}

/**
 * Slim a `window.rawData=` script payload down to the adapter-read keys.
 * Falls back to the full script text (with a warning) when the payload is not
 * strict JSON — never destroys data it cannot parse.
 *
 * @param {string} scriptText - full <script>...</script> text
 * @returns {{ text: string, slimmed: boolean }}
 */
function slimRawDataScript(scriptText) {
  const markerMatch = scriptText.match(/window\.rawData\s*=/);
  if (!markerMatch) return { text: scriptText, slimmed: false };

  const payloadStart = markerMatch.index + markerMatch[0].length;
  const payloadEnd = findJsonEnd(scriptText, payloadStart);
  if (payloadEnd < payloadStart) return { text: scriptText, slimmed: false };

  const payload = scriptText.slice(payloadStart, payloadEnd + 1);
  let parsed;
  try {
    parsed = JSON.parse(payload);
  } catch {
    console.warn(
      `WARN: rawData payload is not strict JSON — keeping full script (${inputArg})`,
    );
    return { text: scriptText, slimmed: false };
  }

  const store = parsed.store ?? {};
  const slimStore = {};
  for (const key of RAW_DATA_KEEP_KEYS) {
    if (store[key] !== undefined) slimStore[key] = store[key];
  }

  const slimPayload = JSON.stringify({ store: slimStore });
  const text =
    scriptText.slice(0, payloadStart) + slimPayload + scriptText.slice(payloadEnd + 1);
  return { text, slimmed: true };
}

/**
 * Re-insert kept scripts before the LAST `</body>` (case-insensitive),
 * or append at end of file when no closing body tag exists.
 *
 * @param {string} html - pruned html without scripts
 * @param {string[]} scripts - kept rawData script texts
 * @returns {string}
 */
function insertBeforeBodyEnd(html, scripts) {
  if (scripts.length === 0) return html;

  const insertion = scripts.join('\n');
  const bodyEndRe = /<\/body\s*>/gi;
  let lastIndex = -1;
  let match;
  while ((match = bodyEndRe.exec(html)) !== null) lastIndex = match.index;

  if (lastIndex === -1) {
    // No closing body tag — append at end of file
    return `${html}${html.endsWith('\n') ? '' : '\n'}${insertion}\n`;
  }
  return `${html.slice(0, lastIndex)}${insertion}\n${html.slice(lastIndex)}`;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
let raw;
try {
  raw = readFileSync(inputPath, 'utf8');
} catch (err) {
  console.error(`ERROR: could not read input file: ${inputPath}`);
  console.error(`  ${err.message}`);
  process.exit(1);
}

const inputBytes = Buffer.byteLength(raw, 'utf8');

// Pass 1: collect rawData carrier scripts (keep-list)
const rawDataScripts = [];
raw.replace(/<script[\s\S]*?<\/script>/gi, (match) => {
  if (/window\.rawData\s*=/.test(match)) rawDataScripts.push(match);
  return '';
});

// Gate: no rawData script and no --slim → refuse (plan requirement)
if (rawDataScripts.length === 0 && !slim) {
  console.error(
    `ERROR: no <script> containing "window.rawData=" found in ${inputArg}.`,
  );
  console.error(
    '  Refusing to emit a fixture without the state carrier unless you explicitly',
  );
  console.error(
    '  opt into a DOM-only fixture: re-run with --slim (image-only / hidden-chart variants).',
  );
  process.exit(1);
}

// --slim: reduce kept rawData payloads to adapter-read keys
if (slim) {
  for (let i = 0; i < rawDataScripts.length; i++) {
    const result = slimRawDataScript(rawDataScripts[i]);
    if (result.slimmed) rawDataScripts[i] = result.text;
  }
}

// Pass 2: strip everything except the kept rawData scripts (RESEARCH Op 5)
let pruned = raw
  .replace(/<script[\s\S]*?<\/script>/gi, '') // trackers/analytics (kept list re-inserted below)
  .replace(/<style[\s\S]*?<\/style>/gi, '')
  .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
  .replace(/<img[^>]*>/gi, '')
  .replace(/<link[^>]*>/gi, '')
  .replace(/<!--[\s\S]*?-->/g, '');

pruned = insertBeforeBodyEnd(pruned, rawDataScripts);
pruned = FIXTURE_HEADER + pruned;

try {
  mkdirSync(dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, pruned, 'utf8');
} catch (err) {
  console.error(`ERROR: could not write output file: ${outputPath}`);
  console.error(`  ${err.message}`);
  process.exit(1);
}

const outputBytes = Buffer.byteLength(pruned, 'utf8');
console.log(
  `pruned ${inputArg} -> ${outputArg} (${inputBytes} -> ${outputBytes} bytes, ` +
    `${Math.round((1 - outputBytes / inputBytes) * 100)}% smaller, ` +
    `${rawDataScripts.length} rawData script(s) kept${slim ? ', slim' : ''})`,
);
process.exit(0);

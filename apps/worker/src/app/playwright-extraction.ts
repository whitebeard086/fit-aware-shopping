import { Injectable } from '@nestjs/common';
import { chromium, type Browser, type Page } from 'playwright';
import { JSDOM } from 'jsdom';
import { lookup } from 'node:dns/promises';
import { isIPv4, isIPv6 } from 'node:net';
import { TemuAdapter, type PageContext, type RawProductData } from '@fit/extraction';

/**
 * Server-side Playwright extraction entrypoint (D-02b / ADR-006).
 *
 * The TemuAdapter already consumes a framework-agnostic `PageContext`
 * (it runs against jsdom in tests), so we wrap a Playwright `Page` in a
 * `PlaywrightPageContext`:
 *   - `url`            -> `page.url()`
 *   - `querySelector` -> jsdom Document parsed from `page.content()`
 *   - `querySelectorAll` -> same jsdom Document
 *   - `click(el)`      -> real Playwright click (mapped by tag + text), then
 *                         re-parse `page.content()` so the post-click re-scan
 *                         sees the revealed chart
 *
 * Selectors stay inside `packages/extraction` (ADR-006) — this file only adapts
 * the DOM source to the adapter's contract.
 */

/**
 * Check whether an IP address is in a private, reserved, or loopback range.
 * Covers RFC 1918, RFC 5735, link-local, loopback, cloud-metadata, CGNAT,
 * reserved, IETF protocol assignments, and benchmarking ranges.
 */
function isPrivateOrReservedIp(ip: string): boolean {
  if (isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    // 10.0.0.0/8
    if (parts[0] === 10) return true;
    // 172.16.0.0/12
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    // 192.168.0.0/16
    if (parts[0] === 192 && parts[1] === 168) return true;
    // 127.0.0.0/8 (loopback)
    if (parts[0] === 127) return true;
    // 169.254.0.0/16 (link-local / cloud metadata)
    if (parts[0] === 169 && parts[1] === 254) return true;
    // 0.0.0.0/8
    if (parts[0] === 0) return true;
    // 100.64.0.0/10 (CGNAT — RFC 6598)
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
    // 240.0.0.0/4 (Reserved for Future Use)
    if (parts[0] >= 240) return true;
    // 192.0.0.0/24 (IETF Protocol Assignments)
    if (parts[0] === 192 && parts[1] === 0 && parts[2] === 0) return true;
    // 198.18.0.0/15 (benchmarking — RFC 2544)
    if (parts[0] === 198 && (parts[1] === 18 || parts[1] === 19)) return true;
    // 198.51.100.0/24 (TEST-NET-2, RFC 5737)
    if (parts[0] === 198 && parts[1] === 51 && parts[2] === 100) return true;
    // 203.0.113.0/24 (TEST-NET-3, RFC 5737)
    if (parts[0] === 203 && parts[1] === 0 && parts[2] === 113) return true;
    // 224.0.0.0/4 (multicast)
    if (parts[0] >= 224 && parts[0] <= 239) return true;
    return false;
  }
  if (isIPv6(ip)) {
    // ::1 (loopback)
    if (ip === '::1') return true;
    // fe80::/10 (link-local): first 10 bits are 1111111010 → fe80:-febf:
    const firstGroup = parseInt(ip.split(':')[0], 16);
    if ((firstGroup & 0xffc0) === 0xfe80) return true;
    // fc00::/7 (unique local)
    if (ip.startsWith('fc') || ip.startsWith('fd')) return true;
    // ::ffff:0:0/96 (IPv4-mapped IPv6)
    if (ip.startsWith('::ffff:')) {
      const mapped = ip.slice(7);
      return isPrivateOrReservedIp(mapped);
    }
    return false;
  }
  return false;
}

/**
 * SSRF defense-in-depth: resolve the hostname and verify no resolved address
 * is in a private/reserved range. This catches DNS-rebinding attacks where a
 * hostname passes the string-based suffix check but resolves to an internal IP.
 *
 * ACCEPTED RISK (WR-01): There is a TOCTOU gap — this check resolves DNS
 * before `page.goto()`, but the browser performs its own DNS resolution during
 * navigation. An attacker controlling DNS could return a public IP for the
 * check and a private IP for the actual request. The primary defense is the
 * URL allowlist in `IsAllowedMarketplaceUrlConstraint` (restricts to
 * *.temu.com), which makes exploitation require controlling a temu.com
 * subdomain. This DNS check is defense-in-depth, not the primary guard.
 */
async function assertNoPrivateDnsRebinding(urlStr: string): Promise<void> {
  const parsed = new URL(urlStr);
  const addresses = await lookup(parsed.hostname, { all: true });
  for (const addr of addresses) {
    if (isPrivateOrReservedIp(addr.address)) {
      throw new Error(
        `SSRF blocked: ${parsed.hostname} resolves to private/reserved IP ${addr.address}`,
      );
    }
  }
}
@Injectable()
export class PlaywrightExtraction {
  constructor(private readonly adapter: TemuAdapter) {}

  /**
   * Size-chart container selector (mirrors the adapter's CHART_SELECTOR). Used
   * only as a best-effort readiness wait after navigation (WR-4).
   */
  private static readonly CHART_SELECTOR = 'table, [class*="sizeGuide"], [class*="size-guide"]';

  /**
   * Render `url` in headless Chromium and extract via the shared TemuAdapter.
   *
   * WR-3: the worker container now runs as a dedicated non-root `playwright`
   * user (see docker/worker/Dockerfile). Chromium still launches with
   * `--no-sandbox` because the minimal Alpine runtime lacks the namespaces the
   * Chromium sandbox needs; this is an accepted, documented trade-off — the
   * browser is additionally contained by the SSRF allow-list (CR-1) so it only
   * ever fetches vetted marketplace hosts, and by `--disable-dev-shm-usage`
   * (avoids `/dev/shm` crashes on larger pages in the small default Docker
   * `/dev/shm`).
   */
  async extract(url: string, externalId?: string): Promise<RawProductData> {
    // `let` + `| undefined` so a failed `launch()` leaves `browser` in a defined
    // (undefined) state — otherwise referencing it in `finally` would throw a
    // TDZ ReferenceError that masks the real launch error (WR-2).
    let browser: Browser | undefined;
    try {
      browser = await chromium.launch({
        args: ['--no-sandbox', '--disable-dev-shm-usage'],
      });
      const page: Page = await browser.newPage();

      // SSRF defense-in-depth: verify the URL doesn't resolve to a private IP
      // (catches DNS-rebinding attacks that bypass the hostname suffix check).
      await assertNoPrivateDnsRebinding(url);

      // WR-4: `networkidle` can hang on long-poll/analytics connections, causing
      // a 30s timeout that fails the job. Use `domcontentloaded` with a bounded
      // timeout, then best-effort wait for the chart container (non-fatal if it
      // never appears — the adapter's click-reveal ladder handles that).
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20_000 });
      await page
        .waitForSelector(PlaywrightExtraction.CHART_SELECTOR, { timeout: 10_000 })
        .catch(() => {
          // best-effort wait — non-fatal if the chart never appears (WR-4)
        });

      // Mutable DOM snapshot: `click` re-parses after the Playwright reveal so
      // the adapter's post-click re-scan (scanVisibleDomChart) observes the
      // revealed chart. querySelector/All always read the latest snapshot.
      const ctx = {
        url: page.url(),
        doc: new JSDOM(await page.content()).window.document,
        async refresh(): Promise<void> {
          ctx.doc = new JSDOM(await page.content()).window.document;
        },
      };

      const pageContext = {
        url: ctx.url,
        querySelector: <T extends Element = Element>(selector: string): T | null =>
          ctx.doc.querySelector<T>(selector),
        querySelectorAll: <T extends Element = Element>(selector: string): T[] =>
          Array.from(ctx.doc.querySelectorAll<T>(selector)),
        click: async (el: Element): Promise<void> => {
          const text = el.textContent?.trim();
          if (text) {
            // WR-5: `text=...` strict mode throws when multiple elements match.
            // Scope to the first match; a failed reveal is non-fatal — the chart
            // may already be present in the SSR state, so we just re-read the DOM.
            try {
              await page.getByText(text, { exact: true }).first().click({ timeout: 5_000 });
            } catch {
              // Non-fatal: skip the reveal, re-read DOM below.
            }
          }
          await ctx.refresh();
        },
      } as PageContext;

      return this.adapter.extractProduct(pageContext);
    } finally {
      // WR-2: launch() may have thrown before `browser` was assigned.
      if (browser) await browser.close();
    }
  }
}

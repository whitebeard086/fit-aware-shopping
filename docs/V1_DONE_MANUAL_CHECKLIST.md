# V1 Done — Manual Verification Checklist

**Purpose:** Manual browser-flow verification for REQ-V1-DONE's extension leg. The scripted e2e gate (`v1-done.e2e-spec.ts`) covers the API loop; this checklist covers the browser flow that the deferred `/jobs` consumer switch cannot yet drive.

**Completion bar:** REQ-V1-DONE is satisfied by a HYBRID of the automated API gate + this manual browser checklist sign-off (per D-08).

---

## Prerequisites

- API running locally (`pnpm dev` or Docker Compose)
- Extension loaded in Chrome (`apps/extension`)
- At least one supported marketplace product page open (e.g., a Temu shirt)

## Checklist

### 1. Extension activates on a supported page

- [ ] Navigate to a Temu goods page (`*.temu.com/goods.html?goods_id=...`)
- [ ] The extension icon shows the active state (not grayed out)
- [ ] The side panel can be opened

### 2. Extraction + normalization

- [ ] Click "Check My Fit" (or equivalent CTA) in the side panel
- [ ] The panel shows "Preparing size chart..." or equivalent loading state
- [ ] The marketplace badge displays correctly (derived from `data.marketplace`, never hardcoded)
- [ ] The size chart is extracted and normalized (sizes appear in the panel)

### 3. Evaluation + recommendation

- [ ] If a fit profile exists: the panel shows a recommended size
- [ ] Per-measurement match status is displayed (the "why" — e.g., "Chest: ✓ fits", "Length: ✗ too long")
- [ ] A confidence level is shown (high/medium/low)
- [ ] Warnings are displayed if any (e.g., ambiguous cells, partial data)

### 4. Insufficient data handling

- [ ] Navigate to a product with a malformed or missing size chart
- [ ] The panel shows the gray `InsufficientDataCard` component (not a fabricated recommendation)
- [ ] The "Re-check page" action is available
- [ ] No invented size recommendation appears

### 5. Early diagnostics

- [ ] If extraction produced warnings: the amber `EarlyDiagnosticsBanner` appears
- [ ] The banner shows the correct error-severity count (singular/plural)

---

## Sign-off

| Item | Status | Date | Notes |
|------|--------|------|-------|
| Extension activates on supported page | | | |
| Extraction + normalization works | | | |
| Evaluation + recommendation works | | | |
| Insufficient data handled safely | | | |
| Early diagnostics displayed | | | |

**Verified by:** _________________ **Date:** _____________

---

## Related Components

- `InsufficientDataCard.tsx` — gray card for untrusted measurements
- `EvaluationCard.tsx` — recommended size + per-measurement status
- `EarlyDiagnosticsBanner.tsx` — amber warning banner

## Related Specs

- `apps/api/src/app/v1-done.e2e-spec.ts` — automated API-level gate
- `apps/api/src/app/extraction/extraction.fixtures.e2e-spec.ts` — fixture regression suite

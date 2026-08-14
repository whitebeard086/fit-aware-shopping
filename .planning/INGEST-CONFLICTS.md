## Conflict Detection Report

### BLOCKERS (0)

None. No LOCKED-vs-LOCKED ADR contradictions (no source carries a locked/Status field — all decisions mechanically `proposed`). No UNKNOWN low-confidence classifications. No cross-ref cycles (graph is a strict DAG). Merge-mode checks not applicable (MODE: new).

### WARNINGS (0)

None. Competing acceptance variants: none found. The two PRDs (`.gsd/REQUIREMENTS.md` R001–R020 and `docs/V1_PLAN.md`) overlap on V1 scope but are consistent — V1_PLAN's Definition-of-done maps to R001–R013 without divergence; no intent is lost by synthesis, so no user pick is required.

### INFO (6)

[INFO] Overlapping ADR registers reconciled — docs/DECISIONS.md canonical, no contradiction
  Found: docs/DECISIONS.md declares ADR-001..ADR-010 (10 entries, no status field)
  Found: .gsd/DECISIONS.md declares D001..D007 (7 entries, no status field)
  Overlap: D001↔ADR-001 (browser-first; D adds WXT+React), D002↔ADR-002 (Nx+pnpm+TS; D adds app/package layout), D003↔ADR-003 (NestJS; D adds module boundaries/DTO validation/structured errors), D004↔ADR-004 (deterministic engine; D adds pure-TS zero-dep + non-revisable), D005↔ADR-005 (AI fallback only; D pins Gemini provider + schema validation + caching), D006↔ADR-006 (marketplace adapters; D adds MarketplaceExtractor interface + Temu adapter + M006 worker timing)
  Rationale: D001–D006 explicitly cite "docs ADR-00X" as their rationale source — the .gsd register is a derived mirror, not a competing source. Statements agree; no contradiction. ADR-007..010 exist only in docs/; D007 (tooling baseline) only in .gsd/.
  Resolution: auto-resolved as consistent duplicates — docs/ register treated as canonical for ADR-scope decisions (it is the fuller register and the one the .gsd register defers to). ALL 17 entries preserved separately in intel/decisions.md with their own source paths; nothing merged.
  Source: docs/DECISIONS.md, .gsd/DECISIONS.md

[INFO] Auto-resolved: package-layout variance — packages/extraction listed in .gsd register only
  Found: .gsd/DECISIONS.md D002 and .gsd/PROJECT.md list packages: types, measurements, fit-engine, db, config, extraction (marketplace adapters)
  Found: docs/ARCHITECTURE.md section 4 and the V1 Implementation Handoff list only packages: db, fit-engine, measurements, types, config (no extraction package)
  Rationale: ADR-006/D006 both mandate marketplace extraction behind a shared adapter interface; the five-package docs layout does not contradict that — it just omits the extraction package. No behavioral conflict.
  Resolution: auto-resolved — docs/ layout (5 packages) recorded as the canonical monorepo layout in intel (ARCHITECTURE.md entry); the extraction package naming noted in intel/context.md; no intent lost.
  Source: docs/ARCHITECTURE.md, .gsd/DECISIONS.md, .gsd/PROJECT.md, docs/Fit-Aware Shopping — V1 Implementation Handoff.md

[INFO] Auto-resolved: workspace scope '@fit' chosen at execution over research-recommended '@fit-aware/*'
  Found: .gsd/phases/01-m001/01-01-RESEARCH.md recommends private scope '@fit-aware/*' (constraints section: "Package naming: use a private scope (@fit-aware/*)")
  Found: .gsd/phases/01-m001/S01-T01-SUMMARY.md records key decision "Workspace scope '@fit' chosen for imports/customConditions (task plan names the '@fit/types' library; docs had no explicit scope)"
  Rationale: docs/ had no explicit package scope; the T01 summary documents the choice openly as an executed decision with rationale; execution outcome supersedes research recommendation (both DOC precedence).
  Resolution: auto-resolved — '@fit' accepted as executed convention (import paths @fit/types); documented in intel/context.md; downstream should use @fit/* paths.
  Source: .gsd/phases/01-m001/01-01-RESEARCH.md, .gsd/phases/01-m001/S01-T01-SUMMARY.md

[INFO] Auto-resolved: DATA_MODEL.md wins over plan-text paraphrase — FitEvaluation field is `score`, not `fitScore`
  Found: .gsd/phases/01-m001/01-01-PLAN.md task T02 text paraphrases FitEvaluation's field as "fitScore"
  Found: docs/DATA_MODEL.md defines FitEvaluation with `score?: number` (also enforced by the API_CONTRACT evaluate response `score` field)
  Rationale: the S01 1:1 no-redesign rule (DATA_MODEL.md is the contract) and SPEC > DOC precedence both point to the doc; T02 recorded the resolution explicitly ("DATA_MODEL.md wins over plan-text paraphrase").
  Resolution: auto-resolved — `score?: number` is the canonical field name; plan text was a paraphrase, not a competing decision.
  Source: docs/DATA_MODEL.md, docs/API_CONTRACT.md, .gsd/phases/01-m001/01-01-PLAN.md, .gsd/phases/01-m001/S01-T02-SUMMARY.md

[INFO] Observed overlap: two PRDs on same scope are complementary, no divergence
  Found: .gsd/REQUIREMENTS.md — capability contract (R001–R020, 13 active) with classes, owning slices, validation status
  Found: docs/V1_PLAN.md — build sequence (Phases 0–8) + Definition of V1 done (8 criteria)
  Overlap: same V1 scope (fit profiles, engine, extraction, API, extension, AI fallback, async workers, hardening)
  Assessment: V1_PLAN Phase deliverables and DoD are consistent with R001–R013 (e.g. "safe insufficient-data result" ↔ R004; "see why it matches/doesn't match" ↔ R002; "system extracts the size chart" ↔ R008). No divergent acceptance criteria on any shared scope.
  Resolution: no action required — synthesized as complementary entries (REQ-R001..R020 from .gsd REQUIREMENTS; REQ-V1-DONE from V1_PLAN). If downstream needs to reconcile further, both sources remain individually traceable.
  Source: .gsd/REQUIREMENTS.md, docs/V1_PLAN.md

[INFO] Note: docs/ARCHITECTURE.md classified ADR via manifest override — proposed, consistent with ADR-002/ADR-004
  Found: docs/ARCHITECTURE.md classified as ADR (manifest override; classifier note: "Content reads as a system architecture/spec; manifest type overrides. No status field present in source, so locked=false.")
  Assessment: ARCHITECTURE.md carries no formal decision statements but pins binding architecture: four runtime surfaces, monorepo layout (apps/{api,web,extension,worker} + packages/{db,fit-engine,measurements,types,config}), fit-engine isolation ("must not import NestJS, Prisma, Redis, Playwright, browser APIs, or an LLM SDK"), and the MarketplaceExtractor boundary. All statements are consistent with ADR-002 (Nx+pnpm+TS layout), ADR-004 (deterministic engine isolation), ADR-005, and ADR-006.
  Resolution: no conflict — synthesized as one proposed decision entry "V1 Software Architecture (system design)" with full source attribution.
  Source: docs/ARCHITECTURE.md, docs/DECISIONS.md

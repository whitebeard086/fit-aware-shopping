# Synthesis Summary

Single entry point for downstream consumers (`gsd-roadmapper`).

## Input

- Classifications consumed: 21 (all files in `.planning/intel/classifications/`)
- Mode: `new` (net-new bootstrap; no existing `.planning/` context)
- Precedence: ADR > SPEC > PRD > DOC (no per-doc overrides; no locked ADRs)
- Cycle detection: PASS — cross-ref graph is a strict DAG (all edges point from `.gsd/` planning docs to `docs/` authoritative files; no cycles; 21 nodes < 50 cap)

## Doc counts by type

| Type | Count | Sources |
|------|-------|---------|
| ADR | 3 | docs/ARCHITECTURE.md, docs/DECISIONS.md, .gsd/DECISIONS.md |
| SPEC | 6 | .gsd/ROADMAP.md, .gsd/phases/01-m001/01-01-PLAN.md, docs/API_CONTRACT.md, docs/DATA_MODEL.md, docs/EXTRACTION.md, docs/FIT_ENGINE.md |
| PRD | 2 | .gsd/REQUIREMENTS.md, docs/V1_PLAN.md |
| DOC | 10 | .gsd/PROJECT.md, .gsd/CODEBASE.md, .gsd/KNOWLEDGE.md, .gsd/STATE.md, .gsd/phases/01-m001/01-CONTEXT.md, 01-01-RESEARCH.md, S01-T01-SUMMARY.md, S01-T02-SUMMARY.md, docs/README.md, docs/Fit-Aware Shopping — V1 Implementation Handoff.md |

## Decisions

- Decision entries: 18 (10 docs ADR-001..010 + 7 .gsd D001..D007 + 1 ARCHITECTURE.md system-design entry)
- Locked: 0 (no Status fields in any source → all mechanically `proposed`)
- Non-revisable: D004 (per .gsd register)
- Overlap: .gsd D001–D006 mirror docs ADR-001..006 with added specificity; D007 unique to .gsd; ADR-007..010 unique to docs. All preserved separately — see `INGEST-CONFLICTS.md` INFO #1.

## Requirements

- Requirement entries: 21
  - Active: 13 — REQ-R001..REQ-R013
  - Deferred: 2 — REQ-R014, REQ-R015
  - Out of scope: 5 — REQ-R016..REQ-R020
  - From docs/V1_PLAN.md: 1 — REQ-V1-DONE (Definition of V1 done)
- Competing acceptance variants: none found (V1_PLAN DoD consistent with R001–R013; .gsd REQUIREMENTS is the capability contract, V1_PLAN is the build sequence)

## Constraints

- Constraint entries: 6
  - api-contract: 1 (V1 API Contract)
  - schema: 1 (V1 Data Model)
  - protocol: 2 (Extraction pipeline, Fit Engine specification)
  - nfr: 2 (Milestone roadmap M001–M007, S01 slice plan constraints)

## Context

- Context topics: 12 (project overview, V1 purpose/UX, scope boundaries + future direction, source-of-truth + handoff rules, repository structure + dependency rules, current execution state, M001 milestone context, S01 research findings, T01 execution, T02 execution, knowledge register, fit philosophy + confidence semantics)

## Conflicts

- BLOCKERS: 0
- WARNINGS (competing variants): 0
- INFO (auto-resolved / transparency): 6
- Detail: `C:/Users/Ejimk/Desktop/product-search/.planning/INGEST-CONFLICTS.md`

## Execution status captured

- M001/S01 in progress: T01 (workspace baseline) done, T02 (packages/types) done, T03–T05 pending; next action T03 per .gsd/STATE.md.

## Intel files

- `C:/Users/Ejimk/Desktop/product-search/.planning/intel/decisions.md`
- `C:/Users/Ejimk/Desktop/product-search/.planning/intel/requirements.md`
- `C:/Users/Ejimk/Desktop/product-search/.planning/intel/constraints.md`
- `C:/Users/Ejimk/Desktop/product-search/.planning/intel/context.md`
- Conflict report: `C:/Users/Ejimk/Desktop/product-search/.planning/INGEST-CONFLICTS.md`

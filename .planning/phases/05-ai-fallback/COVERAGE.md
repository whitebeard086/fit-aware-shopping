# API Coverage — @google/genai (Gemini SDK)

> Full coverage by default. Opt-outs are explicit, reasoned decisions.

Phase 5 integrates the official `@google/genai` 2.18.0 SDK (LOCKED per `.planning/intel/decisions.md` / ADR-005 / AI-SPEC §2) for the Gemini vision extraction fallback (R009). All capability decisions below apply to the surface this phase exercises inside `packages/ai-extraction`.

| capability | decision | reason |
|---|---|---|
| `generateContent` (single-turn, vision `inlineData` + `responseJsonSchema`) | INTEGRATE | Core R009 path — image → structured JSON under strict schema validation |
| `responseJsonSchema` structured output | INTEGRATE | R009 strict-schema contract; `responseSchema` is deprecated (research D-list) |
| client-level `httpOptions.retryOptions` | INTEGRATE | D-14 3-attempt budget wired explicitly for 408/429/5xx |
| `generateContentStream` (streaming) | OPT-OUT | not needed — synchronous bounded extraction with repair-retry loop; single response suffices |
| `countTokens` / token-budget steering | OPT-OUT | not needed — fixed 3-attempt cap (D-14) governs spend; no dynamic steering |
| file upload API (`files.upload`) | OPT-OUT | not needed — image bytes passed inline via `inlineData`; no persistent Google-hosted storage |
| model discovery (`models.list`) | OPT-OUT | not needed — model string pinned `gemini-3.6-flash` (D-13: part of cache key; never `-latest` aliases) |
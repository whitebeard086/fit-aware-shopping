# API Coverage — Phase 2: API

> Full coverage by default. Opt-outs are explicit, reasoned decisions.

**No external API integration:** Phase 2 *builds* the NestJS API — it integrates no third-party API/SDK/service. The detector fired on the literal word "api" in the phase name and goal; re-reading the phase scope confirms the only external touchpoints are Prisma (ORM, local Postgres) and NestJS framework internals — no external service capability surface exists to enumerate. A COVERAGE.md matrix becomes relevant in Phase 5 (Gemini vision extraction) and Phase 4 (marketplace page extraction).

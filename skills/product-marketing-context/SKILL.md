---
name: product-marketing-context
description: Maintain project-scoped positioning, offer, and audience context in context/product-marketing-context.md.
version: 1.0.0
---

# Product Marketing Context

Capture foundational positioning, ICP, switching dynamics, customer language, and proof points once under `projects/<id>/context/product-marketing-context.md` so downstream skills reuse it without repeating intake.

## Draft-First Workflow

1. **Check existing context**: Read `context/product-marketing-context.md` (or related `context/` docs) in the active project first.
   - If present and the task only needs one positioning fact, extract or update just that piece—do not restart a full setup interview.
2. **If missing, auto-draft V1 directly** from existing repo/project evidence (site copy, README, product pages, `context/` docs, metadata):
   - Populate all evident sections using [context-template.md](references/context-template.md) and clearly mark inferred/missing items as `[待确认]`.
   - Ask the user only **"需要修正或补充什么？"** (1–3 targeted gaps at most)—never dump a 12-section intake questionnaire upfront unless the user explicitly asks to build from scratch interactively.
3. **Preserve provenance**: Keep verified/approved positioning distinct from drafted inference, store facts isolated inside the active project, and delegate SEO keyword/URL lifecycle to [project-context](../project-context/SKILL.md).

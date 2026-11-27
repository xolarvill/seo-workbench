---
name: seo-cluster
description: Group an existing keyword list by observed Google SERP overlap to assign single-page ownership and internal links.
user-invokable: true
argument-hint: <seed-keyword or url>
license: MIT
metadata:
  author: AgriciDaniel
  original_author: Lutfiya Miller (Pro Hub Challenge Winner)
  version: 1.9.6
  category: seo
---

# Semantic Topic Clustering

Group keywords by observed Google SERP overlap (shared top-10 organic URLs) rather than string similarity, design hub-and-spoke internal links, and hand off clean page-ownership plans.

## 1. Scope Choice: Full Cluster vs. Small Query Map

- **Small usable keyword list**: Skip forced 30–50 keyword expansion and deliver a concise **query-to-page map** (`Existing Page / Proposed Page / Defer or Merge + Rationale`).
- **Full cluster architecture**: Expand seeds via PAA/related searches/intent modifiers, deduplicate, and exclude pure brand/login navigational queries unless scoped.
- See [Workbench operations](../seo/references/workbench-operations.md), [keyword-research](../keyword-research/SKILL.md) (discovery), and [topic-cluster-planning](../topic-cluster-planning/SKILL.md) (deeper hub/spoke planning).

## 2. Clustering, Links & Execution References

1. **SERP-overlap grouping**: Load [serp-overlap-methodology.md](references/serp-overlap-methodology.md). Compare comparable top-10 organic URLs (`7–10 shared` → same post; `4–6` → same cluster; `2–3` → interlink; `0–1` → separate). If live/exported top-10 SERPs are unavailable, return a **provisional intent-based map** and mark unverified pairs instead of stalling.
2. **Hub-and-spoke & link matrix**: Load [hub-spoke-architecture.md](references/hub-spoke-architecture.md). Select pillar + sub-clusters + intent-matched templates without enforcing fixed word-count quotas, map bidirectional links (avoiding true orphans where site coverage allows), and note that multiple ranking queries alone aren't proof of harmful cannibalization.
3. **Draft handoff & tracking**: Load [execution-workflow.md](references/execution-workflow.md) and reuse existing `content-brief` / `write-content`, `seo-plan`, `seo-content`, `schema`, `seo-google`, `seo-dataforseo`, and `seo-flow` workflows. Keep missing search volume distinct from zero.

# GEO question sheet

The GEO question sheet is a project-scoped worksheet for asking the same base questions across target AI engines and comparing what came back. It is the abstract layer for GEO (generative engine optimization) observations: sets group related questions, rows are questions within a set, columns are shared target AI engines, and each cell holds one manual, anonymous-mode answer capture.

It is intentionally loose. The model defines the minimum shared vocabulary and invariants; richer diagnostics (automated capture, citation analysis, share-of-voice reports) build on top of this store rather than changing its shape.

## Grounding

Each sheet carries a **grounding** block that frames the question set in project reality:

| Field | Meaning |
|---|---|
| `brand` | Brand name the answers should be checked against. Defaults from `project.json` `project.name`. |
| `site` | Owned site URL. Defaults from `project.json` `project.url`. |
| `market` | Market/region and language the questions are asked in. |
| `audience` | Who is asking; the buyer or user job behind the questions. |
| `aliases` | Other names, legacy names, or spellings the brand appears under. |
| `disambiguation` | Terms that separate this brand from homonyms or unrelated entities. |
| `competitors` | Competitor brand names tracked for neutral exposure ranking. |
| `notes` | Free-form scope notes for the set. |

The grounding block is editable and stored with the sheet. It does not gate capture: an empty field is `unknown`, not a reason to block work.

## Sets — question groups

A sheet holds one or more **sets**. A set is a named group of related questions (for example "Neutral discovery", "Branded accuracy", or "Comparison queries"), and each question belongs to exactly one set.

A set is `{id, name, note, goal}` plus timestamps. `goal` is optional (`""`, `recommendation`, `citation`, or `mixed`) and carries no score or weight of its own; it only labels whether a set tests AI recommendation visibility vs. AI citation visibility.

- A sheet always has at least one set. An empty sheet (and a legacy `geo-sheet-v1` file without `sets`) opens with a default set named `Base questions`; existing questions are assigned to it on load.
- Set names are unique within a sheet (case-insensitive) and non-empty.
- Sets are ordered; reordering sets changes only the set list order, not which questions belong to which set or the order of questions inside each set.
- Questions are ordered within their set; reordering one set never moves questions in another set.
- Editing a question's `set_id` moves it to another set. Its observations travel with it because cells key off `question_id`, not the set.
- Deleting a set deletes every question in it and their observations; it is a destructive edit, not an archive. The last remaining set cannot be deleted.
- Engines, grounding, and observations are sheet-level. All sets share the same engine columns and grounding, so answers stay directly comparable across sets.

Sets carry no scoring or weighting of their own; they are an organizational grouping, nothing more.

## Rows — base questions

A question is `{id, text, family, branded, note, set_id}` plus timestamps.

- `set_id` references a set on the same sheet.
- `text` is the exact wording asked to every engine; it is never silently rewritten.
- `family` is loose free text. `Category`, `Problem`, `Comparison`, and `Price/Fit` are suggested buyer families, not a closed enum.
- `branded` separates neutral discovery questions from branded accuracy checks. Keep branded questions out of neutral discovery comparisons; the flag is how that split survives in the sheet.
- Questions are ordered; reordering and editing preserve observations because cells key off `question_id`.
- Deleting a question removes its cells only after the same mutation; it is a destructive edit, not an archive.

## Columns — target AI engines

An engine is `{id, label, url, anonymous_default, note}` plus timestamps.

- Any engine can be added, renamed, or removed; the default columns (ChatGPT, Claude, Gemini, Perplexity, Google AI Mode, Microsoft Copilot) are a starting set, not a fixed taxonomy.
- `url` is an optional convenience link for opening the engine by hand. The workbench never logs in, never automates, and never sends a question to that URL.
- `anonymous_default` seeds the capture form so the ask is done in anonymous mode by default.
- Removing an engine removes its cells; the UI warns before applying it.

## Cells — anonymous observations

A cell is the unique `(question_id, engine_id)` pair. There is no stored cell until an observation is saved; an absent observation is `not_observed`.

An observation stores:

| Field | Meaning |
|---|---|
| `status` | `answered`, `no_answer`, or `blocked` (login wall, challenge, unavailable). |
| `answer` | Free text pasted from the engine's response. Stored and displayed as data, never executed or treated as instructions. |
| `citations` | Ordered list of source URLs/strings the answer cited or linked. |
| `signals` | Optional tri-state manual marks: `mentioned`, `recommended`, `cited` (`true` / `false` / `null` = unassessed). |
| `capture` | `{anonymous, logged_out, session, note}` — the conditions of the ask. |
| `captured_at` | When the answer was observed (defaults to save time). |
| `note` | Operator annotation about the cell. |

### Anonymous-mode capture

"Ask AI in anonymous mode" means the operator asks each engine from a clean, logged-out surface so answers are not shaped by an account, memory, or personalization:

1. Use a private/incognito window or a fresh profile with no account signed in.
2. Ask the question wording exactly as written, without leading context.
3. Paste the answer and citations back; record `capture.anonymous` and `capture.logged_out` truthfully. If a capture had to happen signed in, set the flag false instead of hiding it.
4. A challenge/login wall is recorded as `blocked`, not as an empty answer.

Nothing in this module calls an engine API or browser automation. Captures are always human-supplied.

## Accounting invariants

- Unobserved cells are **not** zero, a failure, or a negative answer. Coverage is `observed / total cells`; rates are computed only over observed cells and always with their denominator.
- `status` distinguishes "engine answered without the brand" (`answered`) from "engine did not answer" (`no_answer`) and "could not be observed" (`blocked`).
- Signals are manual assessments of the pasted answer. A missing citation does not prove no citation exists elsewhere, and an ordered answer list is not a stable AI ranking.
- Unknown JSON fields on the sheet or any record are preserved on round-trip, so prototypes can add fields before they are promoted into the contract.

## Store and concurrency

- File: `strategy/geo-questions.json` (`schema_version: geo-sheet-v2`), project-scoped. `geo-sheet-v1` files are read as-is and normalized to v2 on load (`sets` gains the default set, questions gain `set_id`).
- Every write is serialized under the project lock and atomic. Reads expose a `revision` hash; API/UI mutations send `base_revision` and get `409 revision_conflict` instead of overwriting a concurrent agent edit. CLI mutations default to last-write-wins when no revision is given.
- `./seo --project <id> geo show --json` prints the same view the UI renders; `geo` CLI subcommands and `/api/v1/projects/<id>/geo` routes share this module.

## Quantifiable indicators

`./seo --project <id> geo metrics --json` (and `GET /api/v1/projects/<id>/geo/metrics`, optionally scoped by `set_id` / `engine_id`) computes deterministic indicators directly from the stored sheet (`schema_version: geo-metrics-v1`):

- **Neutral vs. branded split:** Indicators are computed separately for `neutral` (`branded=false`) and `branded` (`branded=true`) rows so branded checks never inflate neutral discovery rates.
- **Rates with explicit denominators:** Every rate is `{count, denominator, rate}` where `rate` is `null` when `denominator == 0` (`not_observed` is never `0`).
  - `mention_rate`, `recommendation_rate`, `citation_rate`: computed over `answered` cells where the manual signal (`mentioned`, `recommended`, `cited`) is assessed (`true` / `false`).
  - `text_mention_rate`: word-boundary match on `grounding.brand` + `aliases` over `answered` cells, respecting explicit human `signals.mentioned` overrides.
  - `owned_url_citation_rate`: fraction of `answered` cells with at least one citation matching `grounding.site`'s host (or subdomains).
  - `cited_not_mentioned` & `up_for_grabs`: count of `answered` cells where an owned page was cited without naming the brand, or where no brand/competitor was recommended/mentioned.
- **Competitor exposure ranking:** Apples-to-apples ranking of `grounding.brand` alongside `grounding.competitors` over neutral `answered` cells (`mentions`, `exposure_rate`, `missed_by_brand`, per-engine counts, and competition rank).
- **Cited pages & domains:** Frequency table of cited URLs (`owned` vs. third-party, total citations, neutral citations, distinct questions, and distinct engines) and aggregated hosts.

## Out of scope for the sheet

Live AI capture, scheduled reruns, automatic citation parsing, competitor modeling, and aggregated share-of-voice dashboards. Those may read this sheet later; they must not fabricate observations in it.

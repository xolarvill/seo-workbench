# GEO question sheet

The GEO question sheet is a project-scoped worksheet for asking the same base questions across target AI engines and comparing what came back. It is the abstract layer for GEO (generative engine optimization) observations: rows are questions, columns are target AI engines, and each cell holds one manual, anonymous-mode answer capture.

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
| `notes` | Free-form scope notes for the set. |

The grounding block is editable and stored with the sheet. It does not gate capture: an empty field is `unknown`, not a reason to block work.

## Rows — base questions

A question is `{id, text, family, branded, note}` plus timestamps.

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

- File: `strategy/geo-questions.json` (`schema_version: geo-sheet-v1`), project-scoped.
- Every write is serialized under the project lock and atomic. Reads expose a `revision` hash; API/UI mutations send `base_revision` and get `409 revision_conflict` instead of overwriting a concurrent agent edit. CLI mutations default to last-write-wins when no revision is given.
- `./seo --project <id> geo show --json` prints the same view the UI renders; `geo` CLI subcommands and `/api/v1/projects/<id>/geo` routes share this module.

## Out of scope for v1

Live AI capture, scheduled reruns, automatic citation parsing, competitor modeling, and aggregated share-of-voice dashboards. Those may read this sheet later; they must not fabricate observations in it.

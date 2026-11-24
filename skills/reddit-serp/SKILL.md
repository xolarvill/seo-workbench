---
name: reddit-serp
description: Use when Reddit threads rank in Google top results or get cited in AI answers for buyer queries, to qualify open threads and draft disclosure-first, non-promotional replies.
---

# Reddit SERP Thread Qualification & Reply Drafting

Identify Reddit discussions that already appear in search results or AI assistant citations for target buyer queries, screen them through strict eligibility gates, and prepare honest, helpful reply drafts.

## Scope & Guardrails

- **Research and reply drafting only:** Never auto-post, never automate Reddit accounts, never astroturf, and never write replies pretending to be an unaffiliated customer.
- **Honest disclosure:** Every draft mentioning your own brand, product, or service must disclose your affiliation clearly and state concrete trade-offs.
- **No link stuffing:** Do not drop promotional URLs unless the subreddit explicitly permits them and the original poster directly asked for a link.

## Step 1: Discover Ranking or Cited Threads

Start from observed buyer, comparison, or troubleshooting queries (from GSC, live SERP checks, or cited URLs observed in [ai-visibility-audit](../ai-visibility-audit/SKILL.md)) to locate Reddit threads currently ranking on page 1 of Google or cited in ChatGPT/Perplexity/Google AI answers.

Keep the exact query or AI prompt alongside each candidate thread URL and capture date.

## Step 2: Apply the Four-Gate Qualification Filter

Every candidate thread must pass **all four gates** before drafting a reply (otherwise mark `SKIP` with the failed gate):

1. **Observed visibility:** The thread ranks in observed search results or appears as a cited source in an observed AI answer for a relevant buyer/evaluation query.
2. **Open for replies:** Confirm the thread is neither `archived` nor `locked` (do not draft replies for closed threads).
3. **Subreddit rules checked:** Read the subreddit's sidebar/posting rules regarding vendor participation, self-promotion, links, and required disclosures or flairs.
4. **Genuine intent match:** The original poster is actively evaluating options, troubleshooting a problem, or asking for real trade-offs (skip pure rants, memes, off-topic threads, or obsolete product versions).

## Step 3: Draft Disclosure-First Replies

Use [reader-experience-review](../reader-experience-review/SKILL.md) for natural, direct prose:

- **Answer the constraint first:** Address the poster's specific workflow, budget, or compatibility constraint in roughly 4–8 concise sentences without marketing slogans.
- **Name 1–2 real alternatives with honest trade-offs:** Explain when a competing option or workaround fits better and where your product genuinely wins or falls short.
- **Disclose affiliation plainly:** State your relationship to the brand upfront whenever your product is mentioned.
- **Respect link rules:** Omit URLs by default; include a non-tracking reference only when subreddit rules allow it and the thread explicitly requests links.

## Deliverable

Save a prioritized queue in the project task or report artifact containing:
- Thread URL, subreddit, and observed query or AI citation source
- Gate check result (`QUALIFIED` vs `SKIP` with reason and subreddit rule notes)
- One ready-to-review reply draft per `QUALIFIED` thread for human approval and manual posting

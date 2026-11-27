---
name: youtube-seo
description: Use when turning a product demo, tutorial, or video transcript into search-optimized YouTube titles, searchable timestamp chapters, companion blog embeds, and VideoObject structured data.
---

# YouTube & Video SEO Packaging

Turn a recorded product demo, tutorial, walkthrough, or transcript (`.srt` / text) into search-ready YouTube metadata, searchable chapters, companion article embed copy, and verifiable `VideoObject` structured data.

## Inputs

Collect or read from the current project before asking:
- Video topic, recorded demo notes, captions, or transcript (`.srt` or plain text with rough timestamps)
- Target audience and search query or reader task
- Companion website page URL (if the video will also be embedded on a site page)

If captions or transcript are unavailable, ask for a rough outline or timestamped bullet summary rather than inventing spoken quotes or timestamps.

## Deliverables

Use [reader-experience-review](../reader-experience-review/SKILL.md) so titles, descriptions, and embed summaries stay clear, specific, and free of filler:

1. **Title Options (2–3 variants):**
   - Match the searcher's task and outcome directly (distinguishing how-to, walkthrough, teardown, or comparison intent) rather than vague clickbait.
   - Include approximate character length as a truncation preview (not a rigid limit).

2. **Searchable Description & `00:00` Chapters:**
   - Lead with a concise 2-sentence summary answering what the viewer learns or resolves.
   - Format chapters starting at `00:00` using specific, searchable sub-steps and entities (for example `02:15 Configure SPF and DKIM TXT records`, never generic labels like `Part 2` or `Next steps`).
   - Add relevant canonical companion links only when authorized and helpful to the viewer.

3. **Companion Page Embed & `VideoObject` Structured Data:**
   - When embedding on an article, guide, or product page, write a short contextual intro and key-takeaways summary visible around the player.
   - Prepare `VideoObject` JSON-LD using [schema](../schema/SKILL.md) rules: populate only visible, verifiable metadata (`name`, `description`, `thumbnailUrl`, `uploadDate`, `duration`, and `contentUrl` or `embedUrl`—never fabricate durations, view counts, or upload dates). Include `hasPart` (`Clip`) entries only if matching timestamps are visible on the page.

4. **Distribution Handoff (Optional):**
   - Point to [content repurposing](../content-strategy/references/content-repurposing.md) if launch clips or social threads are requested.
   - Point to [write-content](../write-content/SKILL.md) if the user wants the transcript expanded into a standalone written guide.

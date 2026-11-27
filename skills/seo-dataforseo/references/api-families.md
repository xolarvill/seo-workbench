# DataForSEO API Families & Source Capability Map

Use this reference to identify candidate DataForSEO endpoint families before verifying callable schema, cost, and parameters on an actually connected connector or supplied export.

## 1. SERP Analysis
- `serp_organic_live_advanced` (`serp <keyword>`): Live Google/Bing/Yahoo (`se`) results — rank, URL, title, description, domain, featured snippets, AI Overviews, PAA.
- `serp_youtube_organic_live_advanced` (`serp-youtube <keyword>`): YouTube ranking videos, channels, views, upload date, URLs.
- `serp_youtube_video_info_live_advanced`, `serp_youtube_video_comments_live_advanced`, `serp_youtube_video_subtitles_live_advanced` (`youtube <video_id>`): Video metadata, top comments, transcripts for GEO citation checks.
- `serp_google_images_live_advanced` (`serp-images <keyword>`): Image rank, alt text, source page URL, image URL, format distribution (`depth` billed per 100-result increment; supports `search_param` like `site:`).

## 2. Keyword Research
- `dataforseo_labs_google_keyword_ideas`, `dataforseo_labs_google_keyword_suggestions`, `dataforseo_labs_google_related_keywords` (`keywords <seed>`): Ideas, volume, CPC, competition, KD, trend.
- `kw_data_google_ads_search_volume` (`volume <keywords>`): Monthly search volume, CPC, competition, monthly series.
- `dataforseo_labs_bulk_keyword_difficulty` (`difficulty <keywords>`): Provider difficulty score with its scale/definition.
- `dataforseo_labs_search_intent` (`intent <keywords>`): Intent classification + confidence score.
- `kw_data_google_trends_explore` (`trends <keyword>`): Time-series trend and seasonality.

## 3. Domain & Competitor Analysis
- `backlinks_summary`, `backlinks_backlinks`, `backlinks_anchors`, `backlinks_referring_domains`, `backlinks_bulk_spam_score`, `backlinks_timeseries_summary` (`backlinks <domain>`): Prefer Workbench's built-in `./seo backlinks collect --help` and `./seo backlinks gap --help` first.
- `dataforseo_labs_google_competitors_domain`, `dataforseo_labs_google_domain_rank_overview`, `dataforseo_labs_bulk_traffic_estimation` (`competitors` / `traffic`): Keyword overlap, estimated domain traffic, rank distribution.
- `dataforseo_labs_google_ranked_keywords`, `dataforseo_labs_google_relevant_pages` (`ranked <domain>`): Ranking keywords, positions, URLs, traffic share.
- `dataforseo_labs_google_domain_intersection`, `backlinks_domain_intersection` (`intersection`): Shared keywords or backlink sources across 2–20 domains.
- `dataforseo_labs_google_subdomains`, `dataforseo_labs_google_top_searches`: Subdomain footprint and branded/domain-mention queries.

## 4. Technical, Content & Business Data
- `on_page_instant_pages`, `on_page_content_parsing`, `on_page_lighthouse`: Prefer local Workbench `tech-audit`, `evidence`, and `performance` collectors before paid remote crawling.
- `domain_analytics_technologies_domain_technologies`, `domain_analytics_whois_overview`: Tech stack & WHOIS (prefer local `./seo technology` first).
- `content_analysis_search`, `content_analysis_summary`, `content_analysis_phrase_trends`: Sentiment, quality, phrase trend data.
- `business_data_business_listings_search`: Local business name, category, NAP, rating, review count, claimed status.

## 5. AI Visibility / GEO
- `ai_optimization_chat_gpt_scraper` (+ `ai_optimization_chat_gpt_scraper_locations`): Live ChatGPT web-search answer text and cited sources for a query/location.
- `ai_opt_llm_ment_search`, `ai_opt_llm_ment_top_domains`, `ai_opt_llm_ment_top_pages`, `ai_opt_llm_ment_agg_metrics`, `ai_opt_llm_ment_cross_agg_metrics`: LLM brand/topic mention volume, top cited domains/pages, and cross-model trends (paired with `ai_optimization_llm_models` and `ai_opt_llm_ment_loc_and_lang`).

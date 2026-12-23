export type ProjectSummary = {
  id: string;
  path: string;
  name: string;
  url: string;
  type: string;
  selectable: boolean;
  valid_state: boolean;
  error?: string;
};

export type Pagination = { offset: number; limit: number; total: number };
export type ViewColumn = { id: string; label: string; default: boolean };

export type EvidenceItem = {
  id: "raw" | "browser" | "technology" | "performance" | "crux" | "gsc" | "ga4" | "business" | "backlinks" | "diff";
  label: string;
  status: string;
};

export type GoogleCredentialProfile = {
  profile: string;
  credential_type: "oauth" | "service_account" | "unknown";
  status: "ready" | "reauth_required" | "incomplete";
  principal?: string | null;
  reusable?: boolean;
  updated_at: string | null;
};

export type CruxVerifyResult = {
  verified: boolean;
  has_data: boolean;
  origin: string;
  detail: string;
};

export type GooglePropertyBinding = {
  profile?: string;
  property?: string;
  permission_level?: string;
  bound_at?: string | null;
  status?: "invalid";
};

export type GoogleIntegration = {
  access: "local_only";
  crux: {
    status: string;
    configured: boolean;
    source: "environment" | "private_file" | "missing";
    removable: boolean;
  };
  gsc: {
    status: string;
    profiles: GoogleCredentialProfile[];
    binding: GooglePropertyBinding | null;
  };
  ga4: {
    status: string;
    configured: boolean;
    profiles: Ga4CredentialProfile[];
    binding: Ga4PropertyBinding | null;
    removable: boolean;
  };
  security: {
    secrets_returned: false;
    storage_mode: string;
    scope: string;
  };
};

export type Ga4CredentialProfile = {
  profile: string;
  credential_type: "oauth" | "service_account" | "unknown";
  status: "ready" | "reauth_required" | "incomplete";
  principal?: string | null;
  reusable?: boolean;
  updated_at: string | null;
};

export type Ga4PropertyBinding = {
  profile?: string;
  property?: string;
  display_name?: string;
  bound_at?: string | null;
  status?: "invalid";
};

export type Ga4Property = {
  property_id: string;
  display_name: string;
  account_id: string;
  account_name: string;
};

export type GscProperty = {
  site_url: string;
  permission_level: string;
};

export type ShopifyIntegration = {
  access: "local_only";
  applicable: boolean;
  status: string;
  configured: boolean;
  source: "private_file" | "missing";
  shop_domain: string | null;
  shop_name: string | null;
  api_version: string;
  scopes: string[];
  write_scope_count: number;
  verified_at: string | null;
  removable: boolean;
  secret_visibility: "write_only";
  crawler_access: {
    configured: boolean;
    status: string;
    domain_host: string | null;
    expires_at: string | null;
    signature_agent: string | null;
    removable: boolean;
    secret_visibility: "write_only";
  };
};

export type DataForSeoIntegration = {
  access: "local_only";
  status: string;
  configured: boolean;
  source: "private_file" | "missing";
  verified_at: string | null;
  removable: boolean;
  secret_visibility: "write_only";
  transport: "rest_v3";
  billing: "metered";
};

export type BingSite = {
  site_url: string;
  is_verified: boolean;
};

export type BingIntegration = {
  access: "local_only";
  status: string;
  configured: boolean;
  source: "environment" | "private_file" | "missing";
  site_url: string | null;
  site_verified: boolean;
  sites: BingSite[];
  sites_count: number;
  unverified_match: string | null;
  verified_at: string | null;
  removable: boolean;
  secret_visibility: "write_only";
  latest_evidence?: { status: string; generated_at?: string | null; path: string } | null;
};

export type FeishuChat = {
  chat_id: string;
  name: string;
  description?: string | null;
  chat_mode?: string | null;
};

export type FeishuIntegration = {
  access: "local_only";
  status: string;
  configured: boolean;
  source: "private_file" | "missing";
  domain: "feishu" | "lark";
  app_id: string | null;
  bot_name: string | null;
  bot_open_id: string | null;
  chat_id: string | null;
  receive_id_type: "chat_id" | "open_id" | null;
  chat_name: string | null;
  chats_warning: string | null;
  verified_at: string | null;
  removable: boolean;
  secret_visibility: "write_only";
};

export type FeishuChatsResult = {
  chats: FeishuChat[];
  warning: string | null;
  integration: FeishuIntegration;
};

export type FeishuTestMessageResult = {
  ok: boolean;
  message_id: string;
  chat_id: string;
};

export type GitBackupProfile = "curated" | "reports-only" | "full" | "custom";

export type GitBackupCategory = {
  id: string;
  label: string;
  description: string;
  locked: boolean;
};

export type GitBackupScope = {
  profile: GitBackupProfile;
  categories: Record<string, boolean>;
  extra_excludes: string[];
  extra_includes: string[];
  max_file_mb: number;
};

export type GitBackupOversizedFile = {
  path: string;
  size_bytes: number;
  size_mb: number;
};

export type GitBackupCategoryBreakdown = {
  id: string;
  label: string;
  enabled: boolean;
  eligible_files: number;
  eligible_bytes: number;
  ignored_files: number;
  ignored_bytes: number;
};

export type GitBackupPreview = {
  scope: GitBackupScope;
  eligible_files: number;
  eligible_bytes: number;
  ignored_files: number;
  ignored_bytes: number;
  oversized_files: GitBackupOversizedFile[];
  category_breakdown: GitBackupCategoryBreakdown[];
};

export type GitBackupIntegration = {
  access: "local_only";
  applicable: boolean;
  status: string;
  git_available: boolean;
  initialized: boolean;
  configured: boolean;
  remote_name: string;
  remote_url: string | null;
  branch: string;
  scope: GitBackupScope;
  categories: GitBackupCategory[];
  presets: GitBackupProfile[];
  changes: {
    clean: boolean;
    staged: number;
    modified: number;
    untracked: number;
    total: number;
    sample: string[];
  };
  sync: {
    ahead: number;
    behind: number;
    has_upstream: boolean;
    head_commit: string | null;
    head_subject: string | null;
    head_committed_at: string | null;
  };
  safety: {
    runtime_ignored: boolean;
    forbidden_tracked: string[];
    tracked_ignored_count: number;
    tracked_ignored_sample: string[];
  };
  timestamps: {
    last_verified_at: string | null;
    last_push_at: string | null;
    last_pull_at: string | null;
    last_error: string | null;
  };
  security: {
    forced_exclusions: string[];
    credential_storage: string;
  };
  preview?: GitBackupPreview;
};

export type GitBackupVerifyResult = {
  ok: boolean;
  reachable: boolean;
  remote_url: string;
  remote_branches: string[];
  integration: GitBackupIntegration;
};

export type GitBackupPushResult = {
  ok: boolean;
  committed?: boolean;
  pushed?: boolean;
  commit?: string | null;
  message?: string | null;
  changed_count: number;
  dry_run?: boolean;
  would_commit?: boolean;
  would_push?: boolean;
  changed_files?: string[];
  oversized_files?: GitBackupOversizedFile[];
  integration: GitBackupIntegration;
};

export type GitBackupScopeResult = {
  ok: boolean;
  pruned_files: string[];
  integration: GitBackupIntegration;
};

export type FileSummary = {
  path: string;
  name: string;
  size: number;
  modified_at: string;
};

export type WeeklyReportSummary = {
  path: string;
  year: number;
  week: number;
  name: string;
  title?: string;
  start: string;
  end: string;
  modified_at: string;
  size: number;
  checked: number;
  total: number;
  carry_over: number;
  inherited_from: number[];
  follow_ups: Array<{ date: string; text: string; title?: string; detail?: string }>;
  linked_reports?: string[];
  starred: boolean;
};

export type SubReportSummary = {
  path: string;
  date: string;
  category: string;
  topic: string;
  format?: "html" | "markdown";
  title?: string;
  modified_at: string;
  size: number;
  starred: boolean;
};

export type ReportFollowUp = {
  date: string;
  text: string;
  title?: string;
  detail?: string;
  year: number;
  week: number;
  path: string;
  state: "overdue" | "upcoming" | "future" | "unknown";
  is_latest?: boolean;
};

export type CarriedOverTrack = {
  task: string;
  label?: string;
  entries: Array<{ year: number; week: number; path: string }>;
  spans: number;
};

export type ReportProgress = {
  follow_ups: ReportFollowUp[];
  overdue: number;
  latest_overdue?: number;
  historical_overdue?: number;
  upcoming: number;
  carried_over_tracks: CarriedOverTrack[];
};

export type ReportArchiveParams = { q?: string; category?: string; year?: number; month?: number };

export type ReportArchive = {
  reports_dir: string;
  weekly: WeeklyReportSummary[];
  sub_reports: SubReportSummary[];
  categories: Record<string, SubReportSummary[]>;
  latest_week: { year: number; week: number } | null;
  filters: { query: string; category: string; year: number | null; month: number | null };
  progress: ReportProgress;
};

export type PresentationCheck = {
  code: string;
  label: string;
  passed: boolean;
  required: boolean;
  detail: string;
};

export type PresentationStatus = {
  ok?: boolean;
  schema_version: string;
  status: "ready" | "ready_with_warnings" | "blocked";
  ready: boolean;
  report_date: string;
  target_week: { year: number; week: number };
  max_statistics_age_hours: number;
  statistics: {
    status: string;
    completed_at?: string;
    age_hours?: number | null;
    common_finalized_end_date?: string | null;
  };
  checks: PresentationCheck[];
  warnings: string[];
  artifact: {
    path: string;
    manifest_path?: string;
    size: number;
    generated_at?: string;
    week?: { year: number; week: number } | null;
  } | null;
};

export type ContentQueueItem = {
  id: string;
  status: string;
  title?: string;
  slug?: string;
  live_url?: string;
  scheduled_at?: string;
  review_thread_id?: string;
  word_count?: number;
  updated_at?: string;
  note?: string;
  warnings?: Array<string | { code?: string; message?: string }>;
  target_keyword?: string;
  [key: string]: unknown;
};

export type ContentOpsAction = {
  id: string;
  cadence: string;
  due: boolean;
  count: number;
  command: string;
  items: ContentQueueItem[];
};

export type ClickChangeDecomposition = {
  method?: string;
  previous_observed_clicks?: number;
  current_observed_clicks?: number;
  observed_click_change?: number;
  exposure_effect?: number;
  ctr_effect?: number;
  reconciled?: boolean;
  top_drivers?: Array<{ query?: string; url?: string; click_change?: number; exposure_effect?: number; ctr_effect?: number }>;
};

export type QueryPortfolioWindow = {
  observed_query_count?: number;
  effective_queries?: number;
  hhi?: number;
  top_1_impression_share?: number;
  top_5_impression_share?: number;
  top_10_impression_share?: number;
};

export type QueryPortfolioStatistics = {
  basis?: string;
  previous?: QueryPortfolioWindow;
  current?: QueryPortfolioWindow;
  new_queries?: number;
  stable_queries?: number;
  lost_queries?: number;
  new_query_impression_share?: number;
  retained_query_impression_share?: number;
  lost_query_impression_share?: number;
};

export type RankingOpportunityStatistics = {
  basis?: string;
  current_impressions?: Record<string, number>;
  current_impression_share?: Record<string, number>;
  positions_4_20_impressions?: number;
  transitions?: Record<string, { cell_count?: number; current_impressions?: number }>;
};

export type CtrBenchmarkStatistics = {
  basis?: string;
  global_ctr?: number;
  prior_strength_impressions?: number;
  bands?: Record<string, unknown>;
  recoverable_clicks?: number;
  recoverable_clicks_unadjusted?: number;
  page_classifications?: Record<string, string>;
  multiple_testing?: Record<string, unknown>;
  actual_clicks?: number;
  actual_impressions?: number;
  expected_clicks?: number;
  click_residual?: number;
  standardized_residual?: number;
  p_value_unadjusted?: number;
  q_value?: number;
  classification?: string;
};

export type SearchChangeConfidenceStatistics = {
  status?: string;
  evidence_grade?: string;
  covered_days?: { previous?: number; current?: number };
  method?: string;
  click_change?: { observed?: number; ci95?: number[]; probability_increase?: number; direction?: string };
  ctr?: { previous?: { estimate?: number; ci95?: number[] }; current?: { estimate?: number; ci95?: number[] } };
  caveat?: string;
};

export type SearchTrendStatistics = {
  status?: string;
  method?: string;
  weeks?: number;
  weekly_clicks?: number[];
  click_slope_per_week?: number;
  normalized_slope?: number;
  direction?: string;
  latest_expected_clicks?: number;
  latest_anomaly_score?: number;
  latest_anomaly?: boolean;
};

export type CommercialValueStatistics = {
  observed_pages?: number;
  currency?: string;
  total_revenue?: number;
  revenue_hhi?: number;
  value_tier_cutoff?: number;
  opportunity_tier_cutoff?: number;
  attribution?: string;
  quadrant?: string;
  revenue_share?: number;
};

export type TechnicalIssueEffect = { rule_id?: string; classification?: string; [key: string]: unknown };
export type TechnicalIssueEffects = {
  schema_version?: string;
  status?: string;
  method?: string;
  tested_rules?: number;
  significant_rules?: number;
  rules?: string[];
  causal_claim?: boolean;
  interpretation?: string;
};

export type PortfolioStatistics = {
  click_change_decomposition?: ClickChangeDecomposition;
  query_portfolio?: QueryPortfolioStatistics;
  ranking_opportunity?: RankingOpportunityStatistics;
  ctr_benchmark?: CtrBenchmarkStatistics;
  search_change_confidence?: SearchChangeConfidenceStatistics;
  search_trend?: SearchTrendStatistics;
  commercial_value?: CommercialValueStatistics;
  technical_issue_effects?: TechnicalIssueEffects | TechnicalIssueEffect[];
  cross_source_consistency?: { status?: string; method?: string; [key: string]: unknown };
  organic_engagement?: { status?: string; previous?: Record<string, unknown>; current?: Record<string, unknown>; [key: string]: unknown };
};

export type StatisticsCoverageSource = {
  count: number;
  first?: string | null;
  last?: string | null;
};

export type StatisticsRegime = {
  id?: string;
  source?: string;
  effective_at?: string;
  description?: string;
  [key: string]: unknown;
};

export type SearchUpdateCategory =
  | "ranking"
  | "indexing"
  | "crawling"
  | "serving"
  | "algorithm"
  | "serp"
  | "competitor"
  | "seasonal"
  | "other";

export type SearchUpdateRecord = {
  id: string;
  source: "google_status" | "manual";
  title: string;
  category: SearchUpdateCategory | string;
  started_at: string;
  ended_at: string | null;
  status: "rolling_out" | "completed";
  url: string;
  summary: string;
};

export type OverlappingSearchUpdate = {
  id: string;
  source: string;
  title: string;
  category: string;
  status: string;
  started_at: string;
  ended_at: string | null;
  overlap_days: number;
  url: string;
};

export type SearchUpdatesResponse = {
  ok: boolean;
  schema_version: string;
  collection_status: string;
  store_path: string;
  last_synced_at: string;
  count: number;
  events: SearchUpdateRecord[];
};

export type StatisticsSearchUpdates = {
  status: string;
  last_synced_at: string;
  count: number;
  window: { start_date: string; end_date: string } | null;
  overlapping: OverlappingSearchUpdate[];
  recent: SearchUpdateRecord[];
  error?: string;
};

export type StatisticsResponse = {
  ok: boolean;
  portfolio: {
    collection_status: string;
    schema_version?: string | null;
    generated_at?: string | null;
    count: number;
    comparability?: Record<string, unknown>;
    source_status?: Record<string, unknown>;
    statistics?: PortfolioStatistics;
  };
  coverage: {
    status: string;
    sources: Record<string, StatisticsCoverageSource>;
  };
  regimes: {
    schema_version?: string;
    collection_status?: string;
    count: number;
    error?: string;
    regimes: StatisticsRegime[];
  };
  search_updates?: StatisticsSearchUpdates;
  business: {
    status: string;
    currency?: string;
    attribution?: Record<string, string>;
    windows: Record<string, Record<string, unknown>>;
  };
};

export type ContentQueueSummary = {
  items: ContentQueueItem[];
  counts: Record<string, number>;
  due_for_indexing: {
    count: number;
    urls?: string[];
    items?: ContentQueueItem[];
  };
  ops: {
    schema_version: string;
    generated_at: string;
    actions: ContentOpsAction[];
  };
  portfolio: {
    collection_status: string;
    count: number;
    counts: Record<string, number>;
    statistics?: PortfolioStatistics;
    items: Array<{ id: string; title: string; url: string; decision: string; recommendation: string }>;
  };
};

export type ContentJobAction = {
  action: string;
  item_id?: string | null;
  confirm?: boolean;
  role?: string;
  profile?: string;
  blog_id?: string;
  period?: "daily" | "weekly";
  report_path?: string;
  title?: string;
  limit?: number;
  allow_warnings?: boolean;
  no_writeback?: boolean;
  project_relative_path?: string;
};

export type Workspace = {
  project_id: string;
  project: {
    name: string;
    url: string;
    type: string;
    description?: string;
  };
  evidence: {
    items: EvidenceItem[];
    performance: {
      score: number | null;
      high_variance: boolean | null;
      metrics: { lcp: number | null; tbt: number | null; cls: number | null };
    };
    technology: {
      summary?: string;
      layers?: Record<string, string[]>;
      seo_impacts?: Array<{ area: string; risk: string; conclusion: string }>;
    };
    channels: Array<{
      channel: string;
      sessions: number;
      users: number;
      engaged: number;
      key_events: number;
    }>;
    business: {
      status: string;
      currency?: string;
      windows: Record<
        string,
        { start_date: string; end_date: string; urls: number; organic_sessions: number; engaged_sessions: number; key_events: number; revenue: number; orders: number }
      >;
    };
    diff: { changes?: number; regressions?: number; improvements?: number };
  };
  changes: {
    count: number;
    due: number;
    counts: Record<string, number>;
    items: Array<{
      id: string;
      status: string;
      change_type: string;
      changed_at: string;
      review_date: string;
      hypothesis: string;
      urls: string[];
      classification?: "winning" | "no_change" | "regressing" | "insufficient_data" | null;
    }>;
  };
  content: ContentQueueSummary;
  keywords?: KeywordSummary;
  recent_files: FileSummary[];
};

export type MarkdownFile = {
  path: string;
  content: string;
  revision: string;
  modified_at: string;
  starred: boolean | null;
};

export type TutorialSummary = {
  slug: string;
  title: string;
  description: string;
  category: string;
  source: string;
};

export type TutorialDocument = TutorialSummary & {
  content: string;
  revision: string;
  modified_at: string;
};

export type WorkbenchEvent = {
  type: string;
  project_id?: string;
  path?: string;
  revision?: string;
  job?: Job;
  at: string;
};

export type Job = {
  id: string;
  project_id: string;
  action: string;
  status: "queued" | "running" | "succeeded" | "failed" | "cancelled";
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  exit_code: number | null;
  output: string;
};

export type TechAuditSchedule = {
  enabled: boolean;
  every_minutes?: number;
  notify_role?: string;
  profile?: string;
  updated_at?: string;
  last_run_at?: string;
  next_run_at?: string;
};

export type TechAuditPage = {
  page_id: string;
  url: string;
  final_url: string;
  status_code: number | null;
  indexability: { status?: string; indexable?: boolean | null };
  title: string;
  meta_description: string;
  meta_keywords: string;
  h1: string[];
  h2: string[];
  inlink_count: number;
  crawl_depth: number;
  response_time_ms: number | null;
  response_size: number;
  issue_ids: string[];
  priority: number;
  last_recrawl_at: string | null;
  last_recrawl_status: number | null;
};

export type TechAuditRun = {
  run_id?: string;
  kind?: string;
  status?: string;
  phase?: string;
  started_at?: string;
  finished_at?: string | null;
  elapsed_seconds?: number;
  processed_urls?: number;
  discovered_urls?: number;
  max_urls?: number;
  sitemap_count?: number;
  sitemap_entries?: number;
  error_count?: number;
  queued_remaining?: number;
};

export type TechAuditHistoryRecord = {
  run_id: string;
  kind: string;
  status: string;
  collection_status: string;
  started_at?: string;
  finished_at?: string | null;
  generated_at?: string;
  summary?: Record<string, number | string | boolean>;
  continuation_of?: string | null;
  active: boolean;
  snapshot_available: boolean;
};

export type TechAuditData = {
  status: "ready" | "no_data";
  snapshot: {
    generated_at?: string;
    run_id?: string;
    collection_status?: string;
    summary?: Record<string, number | string | boolean>;
  };
  history: TechAuditHistoryRecord[];
  run: TechAuditRun | null;
  summary: { pages: number; issues: number; four_oh_four: number; successful_pages: number; crawled_pages?: number; discovered_unique?: number; queued_remaining?: number; continuation_available?: boolean; queue_recovered?: boolean; crawl_batch?: number };
  schedule: TechAuditSchedule;
  last_recrawl: {
    generated_at?: string;
    run_id?: string;
    collection_status?: string;
    target_urls?: string[];
    summary?: Record<string, number | string | boolean>;
  } | null;
  pages: TechAuditPage[];
  pagination: { offset: number; limit: number; total: number };
};

export type TechAuditDataset = "pages" | "links" | "issues";

export type TechAuditViewColumn = ViewColumn;

export type LocaleTotals = {
  locale_count: number;
  clicks?: number | null;
  impressions?: number | null;
  ctr?: number | null;
  position?: number | null;
  opportunity_impressions?: number | null;
  gsc_clicks?: number | null;
  gsc_impressions?: number | null;
};

export type TechAuditViewRow = {
  row_key: string;
  url?: string;
  locale?: string;
  locale_children?: TechAuditViewRow[];
  locale_totals?: LocaleTotals;
  [key: string]: unknown;
};

export type TechAuditIssueRuleSummary = {
  rule_id: string;
  title: string;
  severity: string;
  category: string;
  count: number;
  open_count: number;
  remediation_guidance: string;
};

export type TechAuditIssueFacets = {
  total: number;
  severities: Record<string, number>;
  templates: string[];
  categories: string[];
  workflow_statuses: Record<string, number>;
  rules: TechAuditIssueRuleSummary[];
};

export type TechAuditViewResponse = {
  ok: boolean;
  dataset: TechAuditDataset;
  snapshot: TechAuditData["snapshot"];
  columns: TechAuditViewColumn[];
  rows: TechAuditViewRow[];
  pagination: Pagination;
  facets?: TechAuditIssueFacets;
};

export type TechAuditGraphScope = "internal" | "external";

export type TechAuditGraphNode = {
  id: string;
  url: string;
  label?: string;
  type: "page" | "external_domain";
  crawled: boolean;
  host_relation?: string;
  status_code: number | null;
  indexability: { status?: string; indexable?: boolean | null };
  crawl_depth: number | null;
  inlink_count: number;
  outlink_count: number;
  internal_link_count: number;
  external_link_count: number;
  external_url_count?: number;
  source_page_count?: number;
  title?: string;
};

export type TechAuditGraphEdge = {
  source: string;
  target: string;
  count: number;
  anchor_texts: string[];
  rel: string[];
  urls: string[];
  sitewide?: boolean;
};

export type TechAuditGraphResponse = {
  ok: boolean;
  scope: TechAuditGraphScope;
  snapshot: TechAuditData["snapshot"];
  root: string;
  nodes: TechAuditGraphNode[];
  edges: TechAuditGraphEdge[];
  summary: {
    nodes: number;
    edges: number;
    pages: number;
    external_domains: number;
    orphan_pages?: number;
    orphan_examples?: string[];
    reachable_pages?: number;
    sitewide_edges?: number;
    total_pages?: number;
    total_external_domains?: number;
  };
  truncated: boolean;
};

export type TechAuditDetailResponse = {
  ok: boolean;
  dataset: TechAuditDataset;
  row: TechAuditViewRow;
  issues: Array<Record<string, unknown>>;
  recrawl: Record<string, unknown> | null;
  diff: { comparable: boolean; changes: Array<Record<string, unknown>>; warnings: string[] };
};

export type PageDataset = "actions" | "pages" | "query_conflicts";

export type PageViewColumn = ViewColumn;

export type PageViewRow = {
  row_key: string;
  url?: string;
  title?: string;
  statistics?: PortfolioStatistics;
  locale?: string;
  locale_children?: PageViewRow[];
  locale_totals?: LocaleTotals;
  [key: string]: unknown;
};

export type PageSourceStatus = {
  status: string;
  generated_at?: string | null;
  schema_version?: string | null;
  age_days?: number | null;
  changed_since_refresh?: boolean;
  needs_refresh?: boolean;
  refresh_reasons?: string[];
};

export type PageViewResponse = {
  ok: boolean;
  dataset: PageDataset;
  columns: PageViewColumn[];
  rows: PageViewRow[];
  pagination: Pagination;
  summary: { groups: Record<string, number>; sources?: Record<string, number>; pages: number; query_conflicts: number; statistics?: PortfolioStatistics };
  sources: Record<string, PageSourceStatus>;
};

export type PageDetailResponse = {
  ok: boolean;
  dataset: PageDataset;
  row: PageViewRow;
  page: PageViewRow | null;
  source_record?: Record<string, unknown> | null;
  sources: Record<string, PageSourceStatus>;
  internal_link_candidates?: {
    status: string;
    reason?: string;
    rows: Array<{
      source_url: string;
      target_url: string;
      anchor_candidates: string[];
      already_linked: false;
      cluster_ref: string;
      reason: string;
    }>;
  };
};

export type BacklinkViewColumn = ViewColumn;

export type BacklinkViewRow = {
  id: string;
  source_url: string;
  source_domain: string;
  target_url: string;
  anchor: string;
  follow: boolean | null;
  provider_status: "active" | "lost";
  target_status_code: number | null;
  target_reclaim_candidate: boolean;
  first_seen?: string;
  last_seen?: string;
};

export type BacklinkViewResponse = {
  ok: boolean;
  collection_status: string;
  generated_at?: string | null;
  captured_at?: string | null;
  source?: { name?: string; id?: string; input_path?: string } | null;
  complete_snapshot: boolean;
  summary: Record<string, unknown>;
  comparison: Record<string, unknown>;
  top_anchors: Array<{ anchor: string; count: number }>;
  claims: Record<string, unknown>;
  columns: BacklinkViewColumn[];
  rows: BacklinkViewRow[];
  pagination: Pagination;
};

export type KeywordDataset = "keywords" | "topics" | "research";
export type KeywordDecision = "unreviewed" | "prioritize" | "hold" | "drop";

export type KeywordGscMetrics = {
  query?: string;
  raw_queries?: string[];
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
};

export type KeywordQueryEvidence = KeywordGscMetrics & {
  query: string;
  owner_urls: string[];
};

export type KeywordMarketEvidence = {
  provider: "dataforseo";
  location_code: number;
  language_code: string;
  collected_at: string;
  metrics_updated_at?: string | null;
  search_volume?: number | null;
  cpc?: number | null;
  competition?: number | null;
  competition_level?: string | null;
  intent?: string | null;
  monthly_searches?: Array<{ year: number; month: number; search_volume: number }>;
  search_volume_trend?: { monthly?: number | null; quarterly?: number | null; yearly?: number | null };
  serp?: {
    collected_at?: string;
    se_results_count?: number | null;
    item_types?: string[];
    results?: Array<{ rank?: number | null; title?: string | null; url?: string | null; domain?: string | null; description?: string | null }>;
  };
  cost_usd?: number;
};

export type KeywordOriginKind = "plan" | "pool" | "note" | "observed";

export type KeywordOrigin = {
  kind: KeywordOriginKind;
  label: string;
  path: string;
  keyword?: string;
};

export type KeywordRow = {
  row_key: string;
  keyword?: string;
  managed?: boolean;
  source?: string;
  intent?: string;
  priority_score?: number;
  volume_hint?: number;
  cpc_hint?: number;
  kd_hint?: number;
  market?: KeywordMarketEvidence | null;
  decision?: KeywordDecision;
  stage?: string;
  mapping?: string;
  cluster_ref?: string;
  target_url?: string;
  target_content_id?: string;
  note?: string;
  updated_at?: string | null;
  research_path?: string | null;
  research_updated_at?: string | null;
  gsc?: KeywordGscMetrics | null;
  cluster_gsc?: KeywordGscMetrics | null;
  observed_queries?: KeywordQueryEvidence[];
  content?: { id?: string; title?: string; status?: string; live_url?: string } | null;
  owner_urls?: string[];
  mapping_conflict?: boolean;
  cluster_mapping_conflict?: boolean;
  keyword_count?: number;
  keywords?: string[];
  representative_keyword?: string;
  query_count?: number;
  target_urls?: string[];
  target_content_ids?: string[];
  unassigned?: boolean;
  missing_content?: boolean;
  target_conflict?: boolean;
  content_conflict?: boolean;
  ownership_conflict?: boolean;
  impressions?: number;
  origin?: KeywordOrigin | null;
  origin_key?: string[];
};

export type KeywordSummary = {
  total: number;
  queue: number;
  queue_stages: Record<string, number>;
  unmanaged: number;
  unmapped: number;
  decisions: Record<string, number>;
  stages: Record<string, number>;
};

export type KeywordViewResponse = {
  ok: boolean;
  dataset: KeywordDataset;
  scope?: "" | "queue" | "map";
  rows: KeywordRow[];
  pagination: Pagination;
  summary: KeywordSummary;
  facets: Record<string, string[]>;
  sources: Record<string, { path: string; count: number; collection_status?: string; generated_at?: string | null }>;
  cluster_origins?: Record<string, { kind: KeywordOriginKind; label: string; path: string; keyword?: string }>;
  evidence_window?: { path: string; start?: string | null; end?: string | null; generated_at?: string | null };
  options: {
    clusters: Array<{ id: string; label: string }>;
    content_items: Array<{ id: string; label: string; status: string }>;
  };
  revision: string;
};

export type KeywordPatch = Partial<{
  decision: KeywordDecision;
  cluster_ref: string;
  target_url: string;
  target_content_id: string;
  note: string;
}>;

export type KeywordHandoff = {
  ok: boolean;
  keyword: string;
  existing_path: string | null;
  skill: string;
  context?: string[];
  output_path?: string;
  prompt?: string;
};

export type SeoChangeCreate = {
  urls: string[];
  change_type: "content" | "internal_links" | "metadata" | "performance" | "redirect" | "schema" | "technical" | "other";
  hypothesis: string;
  metrics: string[];
  changed_at?: string | null;
  review_date?: string | null;
  review_after_days?: number;
  status?: "planned" | "shipped";
  note?: string;
};

export type SeoChangeRecord = {
  schema_version?: string;
  id: string;
  created_at?: string;
  changed_at: string;
  review_date: string;
  status: "planned" | "shipped" | "reviewed" | "cancelled";
  change_type: SeoChangeCreate["change_type"];
  urls: string[];
  hypothesis: string;
  expected_metrics: string[];
  note?: string;
  updates?: Array<{ updated_at?: string; previous_status?: string; status?: string; note?: string }>;
};

export type SeoChangesResponse = {
  schema_version: string;
  collection_status: string;
  count: number;
  changes: SeoChangeRecord[];
};
export type ClarityIntegration = {
  configured: boolean;
  status: string;
  runtime_ready: boolean;
  node_version?: string | null;
  runtime_detail?: string | null;
  credential_verified: boolean;
  identity_verified: boolean;
  project_id?: string;
  site_url?: string;
  timezone?: string;
  credential_verified_at?: string | null;
};

export type ClarityQuery = {
  action: "query" | "recordings" | "docs";
  query?: string;
  start?: string;
  end?: string;
  timezone?: string;
  url?: string;
  device?: "Mobile" | "PC" | "Tablet";
  channel?: string;
  count?: number;
  rage_click?: boolean;
  dead_click?: boolean;
  js_error?: boolean;
  force?: boolean;
};

export type ClarityEvidence = {
  collection_status: string;
  transport_status?: string;
  scope_status?: string;
  identity_status?: string;
  capability_status?: string;
  provider_query_description?: string;
  requested_scope?: unknown;
  scope_checks?: Record<string, string>;
  reason_code?: string;
  generated_at?: string;
  observed_scope?: unknown;
  response?: unknown;
  warnings?: string[];
  errors?: string[];
};

export type GeoSetGoal = "" | "recommendation" | "citation" | "mixed";

export type GeoGrounding = {
  brand: string;
  site: string;
  market: string;
  audience: string;
  aliases: string[];
  disambiguation: string[];
  competitors?: string[];
  notes: string;
};

export type GeoEngine = {
  id: string;
  label: string;
  url: string;
  anonymous_default: boolean;
  note: string;
  created_at?: string;
  updated_at?: string;
};

export type GeoSet = {
  id: string;
  name: string;
  note: string;
  goal?: GeoSetGoal;
  created_at?: string;
  updated_at?: string;
};

export type GeoQuestion = {
  id: string;
  text: string;
  family: string;
  branded: boolean;
  note: string;
  set_id: string;
  created_at?: string;
  updated_at?: string;
};

export type GeoSignals = {
  mentioned: boolean | null;
  recommended: boolean | null;
  cited: boolean | null;
};

export type GeoCapture = {
  anonymous: boolean;
  logged_out: boolean;
  session: string;
  note: string;
};

export type GeoObservationStatus = "answered" | "no_answer" | "blocked";
export type GeoCellStatus = GeoObservationStatus | "not_observed";

export type GeoObservation = {
  id: string;
  question_id: string;
  engine_id: string;
  status: GeoObservationStatus;
  answer: string;
  citations: string[];
  competitors_mentioned?: string[];
  signals: GeoSignals;
  capture: GeoCapture;
  captured_at: string;
  note: string;
  created_at?: string;
  updated_at?: string;
};

export type GeoCell = {
  question_id: string;
  engine_id: string;
  status: GeoCellStatus;
  observation: GeoObservation | null;
};

export type GeoSummary = {
  sets: number;
  questions: number;
  engines: number;
  cells: number;
  observed_cells: number;
  not_observed_cells: number;
  answered_cells: number;
  no_answer_cells: number;
  blocked_cells: number;
  coverage: number;
};

export type GeoSheetView = {
  ok: boolean;
  schema_version: string;
  collection_status: string;
  store_path: string;
  grounding_path: string;
  grounding: GeoGrounding;
  engines: GeoEngine[];
  sets: GeoSet[];
  questions: GeoQuestion[];
  observations: GeoObservation[];
  cells: GeoCell[];
  summary: GeoSummary;
  revision: string;
};

export type GeoObservationInput = {
  status?: GeoObservationStatus;
  answer?: string;
  citations?: string[];
  competitors_mentioned?: string[];
  signals?: GeoSignals;
  capture?: Partial<GeoCapture>;
  captured_at?: string;
  note?: string;
};

export type GeoRate = {
  count: number;
  denominator: number;
  rate: number | null;
};

export type GeoSliceMetrics = {
  questions: number;
  cells: number;
  observed_cells: number;
  not_observed_cells: number;
  answered_cells: number;
  no_answer_cells: number;
  blocked_cells: number;
  anonymous_cells: number;
  signed_in_cells: number;
  coverage: GeoRate;
  mention_rate: GeoRate;
  text_mention_rate: GeoRate;
  recommendation_rate: GeoRate;
  citation_rate: GeoRate;
  owned_url_citation_rate: GeoRate;
  cited_not_mentioned: number;
  up_for_grabs: number;
};

export type GeoSetMetrics = {
  id: string;
  name: string;
  goal: GeoSetGoal;
  neutral: GeoSliceMetrics;
  branded: GeoSliceMetrics;
};

export type GeoEngineMetrics = {
  id: string;
  label: string;
  neutral: GeoSliceMetrics;
  branded: GeoSliceMetrics;
};

export type GeoCompetitorRank = {
  rank: number | null;
  name: string;
  is_brand: boolean;
  mentions: number;
  denominator: number;
  exposure_rate: number | null;
  missed_by_brand: number;
  engines: Record<string, number>;
};

export type GeoCitedPage = {
  url: string;
  host: string;
  owned: boolean;
  citations: number;
  neutral_citations: number;
  questions: number;
  engines: number;
};

export type GeoCitedDomain = {
  host: string;
  owned: boolean;
  citations: number;
  pages: number;
  questions: number;
  engines: number;
};

export type GeoMetricsView = {
  ok: boolean;
  schema_version: string;
  store_path: string;
  scope: { set_id: string | null; engine_id: string | null };
  grounding: {
    brand: string;
    site: string;
    owned_host: string;
    competitors: string[];
  };
  neutral: GeoSliceMetrics;
  branded: GeoSliceMetrics;
  all: GeoSliceMetrics;
  by_set: GeoSetMetrics[];
  by_engine: GeoEngineMetrics[];
  competitor_ranking: GeoCompetitorRank[];
  cited_pages: GeoCitedPage[];
  cited_domains: GeoCitedDomain[];
  revision: string;
};

export type PlanStatus = "proposed" | "ongoing" | "done" | "cancelled" | "superseded" | "archived";
export type PlanItemStatus = "proposed" | "accepted" | "in_progress" | "blocked" | "done";
export type PlanItemPriority = "critical" | "high" | "medium" | "low";

export type PlanHistoryEntry = {
  at: string;
  from_status: string | null;
  to_status: string;
  actor: string;
  note: string;
};

export type PlanItemRecord = {
  id: string;
  plan_id: string;
  plan_title?: string;
  source_agent?: string;
  skill?: string;
  title: string;
  description: string;
  leverage: string;
  status: PlanItemStatus;
  priority: PlanItemPriority;
  owner: string;
  urls: string[];
  keywords: string[];
  change_ids: string[];
  evidence_refs: string[];
  created_at: string;
  updated_at: string;
  history: PlanHistoryEntry[];
};

export type PlanRecord = {
  id: string;
  title: string;
  goal: string;
  goal_key: string;
  source_agent: string;
  skill: string;
  status: PlanStatus;
  summary: string;
  evidence_refs: string[];
  notes: string;
  created_at: string;
  updated_at: string;
  history?: PlanHistoryEntry[];
  item_counts?: Record<string, number>;
};

export type LinkedChangeSummary = {
  id: string;
  status: string;
  changed_at: string;
  hypothesis: string;
  change_type: string;
};

export type PlansBoardResponse = {
  ok: boolean;
  schema_version: string;
  collection_status: string;
  store_path: string;
  revision: string;
  updated_at: string;
  plans: PlanRecord[];
  items: PlanItemRecord[];
  linked_changes: Record<string, LinkedChangeSummary>;
  summary: {
    plans: number;
    active_plans: number;
    ongoing_plans?: number;
    done_plans?: number;
    cancelled_plans?: number;
    items: number;
    by_status: Record<string, number>;
    by_leverage: Record<string, number>;
    by_plan_status?: Record<string, number>;
  };
};

export type PlanCreateInput = {
  title: string;
  goal: string;
  goal_key?: string;
  source_agent?: string;
  skill?: string;
  status?: PlanStatus;
  summary?: string;
  evidence_refs?: string[];
  notes?: string;
  created_at?: string;
  base_revision?: string;
};

export type PlanUpdateInput = {
  title?: string;
  goal?: string;
  goal_key?: string;
  source_agent?: string;
  skill?: string;
  status?: PlanStatus;
  summary?: string;
  evidence_refs?: string[];
  notes?: string;
  supersede_siblings?: boolean;
  actor?: string;
  status_note?: string;
  base_revision?: string;
};

export type PlanItemCreateInput = {
  plan_id: string;
  title: string;
  description?: string;
  leverage?: string;
  status?: PlanItemStatus;
  priority?: PlanItemPriority;
  owner?: string;
  urls?: string[];
  keywords?: string[];
  change_ids?: string[];
  evidence_refs?: string[];
  actor?: string;
  note?: string;
  base_revision?: string;
};

export type PlanItemUpdateInput = {
  plan_id?: string;
  title?: string;
  description?: string;
  leverage?: string;
  status?: PlanItemStatus;
  priority?: PlanItemPriority;
  owner?: string;
  urls?: string[];
  keywords?: string[];
  change_ids?: string[];
  evidence_refs?: string[];
  actor?: string;
  note?: string;
  base_revision?: string;
};

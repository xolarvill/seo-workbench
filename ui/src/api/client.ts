import type { BacklinkViewResponse, BingIntegration, BingSite, ContentJobAction, ContentQueueSummary, ContentQueueItem, CruxVerifyResult, DataForSeoIntegration, FeishuChatsResult, FeishuIntegration, FeishuTestMessageResult, FileSummary, Ga4Property, GitBackupIntegration, GitBackupPreview, GitBackupProfile, GitBackupPushResult, GitBackupScopeResult, GitBackupVerifyResult, GoogleIntegration, GscProperty, Job, KeywordDataset, KeywordHandoff, KeywordPatch, KeywordViewResponse, MarkdownFile, PageDataset, PageDetailResponse, PageViewResponse, PresentationStatus, ProjectSummary, ReportArchive, ReportArchiveParams, SeoChangeCreate, SeoChangesResponse, ShopifyIntegration, StatisticsResponse, TechAuditData, TechAuditDataset, TechAuditDetailResponse, TechAuditGraphResponse, TechAuditSchedule, TechAuditViewResponse, TutorialDocument, TutorialSummary, Workspace } from "./types";


export class ApiError extends Error {
  status: number;
  detail: unknown;

  constructor(status: number, message: string, detail: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", ...options?.headers },
    ...options,
  });
  const raw = await response.text();
  let payload: ({ detail?: unknown } & T) | null = null;
  try {
    payload = (raw ? JSON.parse(raw) : {}) as { detail?: unknown } & T;
  } catch {
    throw new ApiError(response.status, `Workbench returned an invalid response (${response.status}).`, null);
  }
  if (!response.ok) {
    const detail = payload.detail;
    const message = typeof detail === "string"
      ? detail
      : Array.isArray(detail) && typeof detail[0]?.msg === "string"
        ? detail[0].msg
        : detail && typeof detail === "object" && "message" in detail && typeof detail.message === "string"
          ? detail.message
          : `Workbench request failed with ${response.status}`;
    throw new ApiError(response.status, message, detail);
  }
  return payload;
}

export async function fetchClarityIntegration(projectId: string) {
  return (await request<{ integration: import("./types").ClarityIntegration }>(`/api/v1/projects/${encodeURIComponent(projectId)}/integrations/clarity`)).integration;
}

export async function saveClarityCredentials(projectId: string, token: string, clarityProject: string, timezone: string) {
  return (await request<{ integration: import("./types").ClarityIntegration }>(`/api/v1/projects/${encodeURIComponent(projectId)}/integrations/clarity/credentials`,
    { method: "PUT", body: JSON.stringify({ token, project_id: clarityProject, timezone }) })).integration;
}

export async function verifyClarityConnection(projectId: string) {
  return (await request<{ integration: import("./types").ClarityIntegration }>(`/api/v1/projects/${encodeURIComponent(projectId)}/integrations/clarity/verify`, { method: "POST" })).integration;
}

export async function deleteClarityCredentials(projectId: string) {
  return (await request<{ integration: import("./types").ClarityIntegration }>(`/api/v1/projects/${encodeURIComponent(projectId)}/integrations/clarity/credentials`, { method: "DELETE" })).integration;
}

export async function startClarityQuery(projectId: string, query: import("./types").ClarityQuery) {
  return (await request<{ job: Job }>(`/api/v1/projects/${encodeURIComponent(projectId)}/clarity/jobs`, { method: "POST", body: JSON.stringify(query) })).job;
}

export async function fetchClarityEvidence(projectId: string, kind: string) {
  return (await request<{ evidence: import("./types").ClarityEvidence }>(`/api/v1/projects/${encodeURIComponent(projectId)}/clarity/evidence/${encodeURIComponent(kind)}`)).evidence;
}

export async function fetchClarityRecordingLinks(projectId: string): Promise<string[]> {
  return (await request<{ links: string[] }>(`/api/v1/projects/${encodeURIComponent(projectId)}/clarity/recording-links`)).links;
}

function queryString<T extends object>(params: T) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== "") search.set(key, String(value));
  });
  return search.toString();
}

export async function fetchProjects(): Promise<ProjectSummary[]> {
  const payload = await request<{ projects: ProjectSummary[] }>("/api/v1/projects");
  return payload.projects;
}

export async function fetchWorkspace(projectId: string): Promise<Workspace> {
  const payload = await request<{ workspace: Workspace }>(`/api/v1/projects/${encodeURIComponent(projectId)}/workspace`);
  return payload.workspace;
}

export async function fetchGoogleIntegration(projectId: string): Promise<GoogleIntegration> {
  const payload = await request<{ integration: GoogleIntegration }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/google`,
  );
  return payload.integration;
}

export async function saveCruxKey(projectId: string, apiKey: string): Promise<GoogleIntegration> {
  const payload = await request<{ integration: GoogleIntegration }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/google/crux`,
    { method: "PUT", body: JSON.stringify({ api_key: apiKey }) },
  );
  return payload.integration;
}

export async function deleteCruxKey(projectId: string): Promise<GoogleIntegration> {
  const payload = await request<{ integration: GoogleIntegration }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/google/crux`,
    { method: "DELETE" },
  );
  return payload.integration;
}

export async function verifyCruxKey(projectId: string): Promise<CruxVerifyResult> {
  const payload = await request<{ ok: boolean } & CruxVerifyResult>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/google/crux/verify`,
    { method: "POST", body: "{}" },
  );
  return {
    verified: payload.verified,
    has_data: payload.has_data,
    origin: payload.origin,
    detail: payload.detail,
  };
}

export async function importGscCredentials(
  projectId: string,
  profile: string,
  credentialType: "auto" | "oauth" | "service_account",
  credential: Record<string, unknown>,
): Promise<GoogleIntegration> {
  const payload = await request<{ integration: GoogleIntegration }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/google/gsc/credentials`,
    {
      method: "POST",
      body: JSON.stringify({ profile, credential_type: credentialType, credential }),
    },
  );
  return payload.integration;
}

export async function fetchGscProperties(projectId: string, profile: string): Promise<GscProperty[]> {
  const payload = await request<{ properties: GscProperty[] }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/google/gsc/properties`,
    { method: "POST", body: JSON.stringify({ profile }) },
  );
  return payload.properties;
}

export async function saveGscBinding(projectId: string, profile: string, property: string): Promise<GoogleIntegration> {
  const payload = await request<{ integration: GoogleIntegration }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/google/gsc/binding`,
    { method: "PUT", body: JSON.stringify({ profile, property }) },
  );
  return payload.integration;
}

export async function deleteGscBinding(projectId: string): Promise<GoogleIntegration> {
  const payload = await request<{ integration: GoogleIntegration }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/google/gsc/binding`,
    { method: "DELETE" },
  );
  return payload.integration;
}

export async function deleteGscProfile(projectId: string, profile: string): Promise<GoogleIntegration> {
  const payload = await request<{ integration: GoogleIntegration }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/google/gsc/profiles/${encodeURIComponent(profile)}`,
    { method: "DELETE" },
  );
  return payload.integration;
}

export async function importGa4Credentials(
  projectId: string,
  profile: string,
  credential: Record<string, unknown>,
  credentialType: "auto" | "oauth" | "service_account" | "oauth_token" = "auto",
): Promise<GoogleIntegration> {
  const payload = await request<{ integration: GoogleIntegration }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/google/ga4/credentials`,
    { method: "POST", body: JSON.stringify({ profile, credential_type: credentialType, credential }) },
  );
  return payload.integration;
}

export async function deleteGa4Profile(projectId: string, profile: string): Promise<GoogleIntegration> {
  const payload = await request<{ integration: GoogleIntegration }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/google/ga4/profiles/${encodeURIComponent(profile)}`,
    { method: "DELETE" },
  );
  return payload.integration;
}

export async function reuseGoogleCredential(
  projectId: string,
  target: "gsc" | "ga4",
  sourceProfile: string,
  profile?: string,
): Promise<GoogleIntegration> {
  const payload = await request<{ integration: GoogleIntegration }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/google/${target}/reuse`,
    {
      method: "POST",
      body: JSON.stringify(profile ? { source_profile: sourceProfile, profile } : { source_profile: sourceProfile }),
    },
  );
  return payload.integration;
}

export async function fetchGa4Properties(projectId: string, profile: string): Promise<Ga4Property[]> {
  const payload = await request<{ properties: Ga4Property[] }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/google/ga4/properties`,
    { method: "POST", body: JSON.stringify({ profile }) },
  );
  return payload.properties;
}

export async function saveGa4Binding(projectId: string, profile: string, property: string): Promise<GoogleIntegration> {
  const payload = await request<{ integration: GoogleIntegration }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/google/ga4/binding`,
    { method: "PUT", body: JSON.stringify({ profile, property }) },
  );
  return payload.integration;
}

export async function deleteGa4Binding(projectId: string): Promise<GoogleIntegration> {
  const payload = await request<{ integration: GoogleIntegration }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/google/ga4/binding`,
    { method: "DELETE" },
  );
  return payload.integration;
}

export async function fetchShopifyIntegration(projectId: string): Promise<ShopifyIntegration> {
  const payload = await request<{ integration: ShopifyIntegration }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/shopify`,
  );
  return payload.integration;
}

export async function saveShopifyCredentials(projectId: string, shopDomain: string, accessToken: string): Promise<ShopifyIntegration> {
  const payload = await request<{ integration: ShopifyIntegration }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/shopify/credentials`,
    { method: "PUT", body: JSON.stringify({ shop_domain: shopDomain, access_token: accessToken }) },
  );
  return payload.integration;
}

export async function verifyShopifyCredentials(projectId: string): Promise<ShopifyIntegration> {
  const payload = await request<{ integration: ShopifyIntegration }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/shopify/verify`,
    { method: "POST", body: "{}" },
  );
  return payload.integration;
}

export async function deleteShopifyCredentials(projectId: string): Promise<ShopifyIntegration> {
  const payload = await request<{ integration: ShopifyIntegration }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/shopify/credentials`,
    { method: "DELETE" },
  );
  return payload.integration;
}

export async function fetchBingIntegration(projectId: string): Promise<BingIntegration> {
  const payload = await request<{ integration: BingIntegration }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/bing`,
  );
  return payload.integration;
}

export async function saveBingCredentials(projectId: string, apiKey: string, siteUrl?: string): Promise<BingIntegration> {
  const payload = await request<{ integration: BingIntegration }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/bing/credentials`,
    {
      method: "PUT",
      body: JSON.stringify(siteUrl ? { api_key: apiKey, site_url: siteUrl } : { api_key: apiKey }),
    },
  );
  return payload.integration;
}

export async function verifyBingConnection(projectId: string): Promise<BingIntegration> {
  const payload = await request<{ integration: BingIntegration }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/bing/verify`,
    { method: "POST", body: "{}" },
  );
  return payload.integration;
}

export async function fetchBingSites(projectId: string): Promise<{ sites: BingSite[]; integration: BingIntegration }> {
  return request<{ sites: BingSite[]; integration: BingIntegration }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/bing/sites`,
  );
}

export async function saveBingBinding(projectId: string, siteUrl: string): Promise<BingIntegration> {
  const payload = await request<{ integration: BingIntegration }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/bing/binding`,
    { method: "PUT", body: JSON.stringify({ site_url: siteUrl }) },
  );
  return payload.integration;
}

export async function deleteBingCredentials(projectId: string): Promise<BingIntegration> {
  const payload = await request<{ integration: BingIntegration }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/bing/credentials`,
    { method: "DELETE" },
  );
  return payload.integration;
}

export async function fetchFeishuIntegration(projectId: string): Promise<FeishuIntegration> {
  const payload = await request<{ integration: FeishuIntegration }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/feishu`,
  );
  return payload.integration;
}

export async function fetchGitBackupIntegration(projectId: string, preview = false): Promise<GitBackupIntegration> {
  const query = preview ? "?preview=true" : "";
  const payload = await request<{ integration: GitBackupIntegration }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/git-backup${query}`,
  );
  return payload.integration;
}

export async function configureGitBackup(
  projectId: string,
  body: {
    remote_url?: string | null;
    branch?: string;
    profile?: GitBackupProfile;
    categories?: Record<string, boolean>;
    extra_excludes?: string[];
    extra_includes?: string[];
    max_file_mb?: number;
  },
): Promise<GitBackupIntegration> {
  const payload = await request<{ integration: GitBackupIntegration }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/git-backup/config`,
    { method: "PUT", body: JSON.stringify(body) },
  );
  return payload.integration;
}

export async function updateGitBackupScope(
  projectId: string,
  body: {
    profile?: GitBackupProfile;
    categories?: Record<string, boolean>;
    extra_excludes?: string[];
    extra_includes?: string[];
    max_file_mb?: number;
    prune_ignored?: boolean;
  },
): Promise<GitBackupScopeResult> {
  return request<GitBackupScopeResult>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/git-backup/scope`,
    { method: "PUT", body: JSON.stringify(body) },
  );
}

export async function previewGitBackupScope(
  projectId: string,
  body: {
    profile?: GitBackupProfile;
    categories?: Record<string, boolean>;
    extra_excludes?: string[];
    extra_includes?: string[];
    max_file_mb?: number;
  },
): Promise<GitBackupPreview> {
  const payload = await request<{ preview: GitBackupPreview }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/git-backup/scope/preview`,
    { method: "POST", body: JSON.stringify(body) },
  );
  return payload.preview;
}

export async function verifyGitBackupRemote(projectId: string): Promise<GitBackupVerifyResult> {
  return request<GitBackupVerifyResult>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/git-backup/verify`,
    { method: "POST", body: "{}" },
  );
}

export async function pushGitBackup(
  projectId: string,
  body: { message?: string; push?: boolean; dry_run?: boolean; allow_large?: boolean } = {},
): Promise<GitBackupPushResult> {
  return request<GitBackupPushResult>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/git-backup/push`,
    { method: "POST", body: JSON.stringify(body) },
  );
}

export async function pullGitBackup(projectId: string): Promise<{ ok: boolean; pulled: boolean; integration: GitBackupIntegration }> {
  return request<{ ok: boolean; pulled: boolean; integration: GitBackupIntegration }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/git-backup/pull`,
    { method: "POST", body: "{}" },
  );
}

export async function disconnectGitBackupRemote(projectId: string): Promise<GitBackupIntegration> {
  const payload = await request<{ integration: GitBackupIntegration }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/git-backup/remote`,
    { method: "DELETE" },
  );
  return payload.integration;
}

export async function saveFeishuCredentials(
  projectId: string,
  appId: string,
  appSecret: string,
  domain: "feishu" | "lark" = "feishu",
  chatId?: string,
): Promise<FeishuIntegration> {
  const payload = await request<{ integration: FeishuIntegration }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/feishu/credentials`,
    {
      method: "PUT",
      body: JSON.stringify(
        chatId
          ? { domain, app_id: appId, app_secret: appSecret, chat_id: chatId }
          : { domain, app_id: appId, app_secret: appSecret },
      ),
    },
  );
  return payload.integration;
}

export async function verifyFeishuConnection(projectId: string): Promise<FeishuIntegration> {
  const payload = await request<{ integration: FeishuIntegration }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/feishu/verify`,
    { method: "POST", body: "{}" },
  );
  return payload.integration;
}

export async function fetchFeishuChats(projectId: string): Promise<FeishuChatsResult> {
  return request<FeishuChatsResult>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/feishu/chats`,
  );
}

export async function saveFeishuBinding(projectId: string, chatId: string, chatName = ""): Promise<FeishuIntegration> {
  const payload = await request<{ integration: FeishuIntegration }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/feishu/binding`,
    { method: "PUT", body: JSON.stringify({ chat_id: chatId, chat_name: chatName }) },
  );
  return payload.integration;
}

export async function deleteFeishuBinding(projectId: string): Promise<FeishuIntegration> {
  const payload = await request<{ integration: FeishuIntegration }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/feishu/binding`,
    { method: "DELETE" },
  );
  return payload.integration;
}

export async function sendFeishuTestMessage(projectId: string): Promise<FeishuTestMessageResult> {
  return request<FeishuTestMessageResult>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/feishu/test-message`,
    { method: "POST", body: "{}" },
  );
}

export async function deleteFeishuCredentials(projectId: string): Promise<FeishuIntegration> {
  const payload = await request<{ integration: FeishuIntegration }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/feishu/credentials`,
    { method: "DELETE" },
  );
  return payload.integration;
}

export async function saveShopifyCrawlerAccess(
  projectId: string,
  domainHost: string,
  signature: string,
  signatureInput: string,
  signatureAgent: string,
  expiresAt: string,
): Promise<ShopifyIntegration> {
  const payload = await request<{ integration: ShopifyIntegration }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/shopify/crawler-access`,
    {
      method: "PUT",
      body: JSON.stringify({
        domain_host: domainHost,
        signature,
        signature_input: signatureInput,
        signature_agent: signatureAgent,
        expires_at: expiresAt,
      }),
    },
  );
  return payload.integration;
}

export async function deleteShopifyCrawlerAccess(projectId: string): Promise<ShopifyIntegration> {
  const payload = await request<{ integration: ShopifyIntegration }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/shopify/crawler-access`,
    { method: "DELETE" },
  );
  return payload.integration;
}

export async function fetchDataForSeoIntegration(projectId: string): Promise<DataForSeoIntegration> {
  const payload = await request<{ integration: DataForSeoIntegration }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/dataforseo`,
  );
  return payload.integration;
}

export async function saveDataForSeoCredentials(projectId: string, apiLogin: string, apiPassword: string): Promise<DataForSeoIntegration> {
  const payload = await request<{ integration: DataForSeoIntegration }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/dataforseo/credentials`,
    { method: "PUT", body: JSON.stringify({ api_login: apiLogin, api_password: apiPassword }) },
  );
  return payload.integration;
}

export async function deleteDataForSeoCredentials(projectId: string): Promise<DataForSeoIntegration> {
  const payload = await request<{ integration: DataForSeoIntegration }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/dataforseo/credentials`,
    { method: "DELETE" },
  );
  return payload.integration;
}

export async function fetchFiles(projectId: string): Promise<FileSummary[]> {
  const payload = await request<{ files: FileSummary[] }>(`/api/v1/projects/${encodeURIComponent(projectId)}/files`);
  return payload.files;
}

export async function fetchReportArchive(projectId: string, params: ReportArchiveParams = {}): Promise<ReportArchive> {
  const query = queryString(params);
  return request<ReportArchive>(`/api/v1/projects/${encodeURIComponent(projectId)}/reports${query ? `?${query}` : ""}`);
}

export async function updateReportStar(projectId: string, path: string, starred: boolean): Promise<{ path: string; starred: boolean }> {
  const payload = await request<{ star: { path: string; starred: boolean } }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/reports/star`,
    { method: "PUT", body: JSON.stringify({ path, starred }) },
  );
  return payload.star;
}

export async function fetchPresentationStatus(projectId: string): Promise<PresentationStatus> {
  return request<PresentationStatus>(`/api/v1/projects/${encodeURIComponent(projectId)}/reports/presentation`);
}

export async function downloadPresentationPdf(projectId: string): Promise<Blob> {
  const response = await fetch(`/api/v1/projects/${encodeURIComponent(projectId)}/reports/presentation/pdf`, {
    credentials: "same-origin",
  });
  if (!response.ok) throw new Error(`Presentation PDF download failed (${response.status}).`);
  return response.blob();
}

export async function fetchMarkdown(projectId: string, path: string): Promise<MarkdownFile> {
  const payload = await request<{ file: MarkdownFile }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/files/${path.split("/").map(encodeURIComponent).join("/")}`,
  );
  return payload.file;
}

export function reportAssetUrl(projectId: string, source: string, documentPath: string): string {
  const params = new URLSearchParams({ source, document: documentPath });
  return `/api/v1/projects/${encodeURIComponent(projectId)}/report-asset?${params.toString()}`;
}

export async function fetchReportAssetText(
  projectId: string,
  source: string,
  documentPath: string,
  signal?: AbortSignal,
): Promise<string> {
  const response = await fetch(reportAssetUrl(projectId, source, documentPath), {
    credentials: "same-origin",
    signal,
  });
  const text = await response.text();
  if (!response.ok) {
    let message = `Unable to load report asset (${response.status}).`;
    try {
      const parsed = JSON.parse(text) as { detail?: unknown };
      if (typeof parsed.detail === "string") message = parsed.detail;
    } catch {
      // plain text or HTML error response
    }
    throw new ApiError(response.status, message, null);
  }
  return text;
}

export async function fetchTutorials(): Promise<TutorialSummary[]> {
  const payload = await request<{ tutorials: TutorialSummary[] }>("/api/v1/tutorials");
  return payload.tutorials;
}

export async function fetchTutorial(slug: string): Promise<TutorialDocument> {
  const payload = await request<{ tutorial: TutorialDocument }>(`/api/v1/tutorials/${encodeURIComponent(slug)}`);
  return payload.tutorial;
}

export async function saveMarkdown(
  projectId: string,
  path: string,
  content: string,
  baseRevision: string | null,
): Promise<{ revision: string; modified_at: string }> {
  const payload = await request<{ file: { revision: string; modified_at: string } }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/files/${path.split("/").map(encodeURIComponent).join("/")}`,
    {
      method: "PUT",
      body: JSON.stringify({ content, base_revision: baseRevision }),
    },
  );
  return payload.file;
}

export async function createMarkdown(
  projectId: string,
  path: string,
  content: string,
): Promise<{ revision: string; modified_at: string }> {
  const payload = await request<{ file: { revision: string; modified_at: string } }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/files/${path.split("/").map(encodeURIComponent).join("/")}`,
    {
      method: "POST",
      body: JSON.stringify({ content }),
    },
  );
  return payload.file;
}

export async function fetchJobs(projectId: string): Promise<Job[]> {
  const payload = await request<{ jobs: Job[] }>(`/api/v1/projects/${encodeURIComponent(projectId)}/jobs`);
  return payload.jobs;
}

export async function fetchTechAudit(projectId: string): Promise<TechAuditData> {
  return request<TechAuditData>(`/api/v1/projects/${encodeURIComponent(projectId)}/tech-audit`);
}

export type TechAuditViewParams = {
  dataset: TechAuditDataset;
  run_id?: string;
  q?: string;
  status?: string;
  indexability?: string;
  host_relation?: string;
  rule_id?: string;
  template?: string;
  category?: string;
  severity?: string;
  priority_tier?: string;
  workflow_status?: string;
  sort?: string;
  direction?: "asc" | "desc";
  limit?: number;
  offset?: number;
  group_locales?: boolean;
};

export async function fetchTechAuditView(projectId: string, params: TechAuditViewParams): Promise<TechAuditViewResponse> {
  return request<TechAuditViewResponse>(`/api/v1/projects/${encodeURIComponent(projectId)}/tech-audit/view?${queryString(params)}`);
}

export type TechAuditGraphParams = {
  scope: "internal" | "external";
  run_id?: string;
  max_nodes?: number;
  max_edges?: number;
};

export async function fetchTechAuditGraph(projectId: string, params: TechAuditGraphParams): Promise<TechAuditGraphResponse> {
  return request<TechAuditGraphResponse>(`/api/v1/projects/${encodeURIComponent(projectId)}/tech-audit/graph?${queryString(params)}`);
}

export async function fetchTechAuditDetail(projectId: string, dataset: TechAuditDataset, key: string, runId = ""): Promise<TechAuditDetailResponse> {
  return request<TechAuditDetailResponse>(`/api/v1/projects/${encodeURIComponent(projectId)}/tech-audit/view/detail?${queryString({ dataset, key, run_id: runId })}`);
}

export async function deleteTechAuditRun(projectId: string, runId: string): Promise<{ deleted_run_id: string; latest_run_id: string | null }> {
  return request(`/api/v1/projects/${encodeURIComponent(projectId)}/tech-audit/history/${encodeURIComponent(runId)}`, { method: "DELETE" });
}

export type PageViewParams = {
  dataset: PageDataset;
  group?: string;
  q?: string;
  source?: string;
  page_type?: string;
  decision?: string;
  status?: string;
  sort?: string;
  direction?: "asc" | "desc";
  limit?: number;
  offset?: number;
  group_locales?: boolean;
};

export async function fetchPageView(projectId: string, params: PageViewParams): Promise<PageViewResponse> {
  return request<PageViewResponse>(`/api/v1/projects/${encodeURIComponent(projectId)}/pages/view?${queryString(params)}`);
}

export async function fetchPageDetail(projectId: string, dataset: PageDataset, key: string): Promise<PageDetailResponse> {
  return request<PageDetailResponse>(`/api/v1/projects/${encodeURIComponent(projectId)}/pages/view/detail?${queryString({ dataset, key })}`);
}

export type BacklinkViewParams = {
  q?: string;
  status?: string;
  follow?: string;
  reclaim_only?: boolean;
  sort?: string;
  direction?: "asc" | "desc";
  limit?: number;
  offset?: number;
  group_locales?: boolean;
};

export async function fetchBacklinkView(projectId: string, params: BacklinkViewParams = {}): Promise<BacklinkViewResponse> {
  return request<BacklinkViewResponse>(`/api/v1/projects/${encodeURIComponent(projectId)}/backlinks/view?${queryString(params)}`);
}

export type KeywordViewParams = {
  dataset: KeywordDataset;
  q?: string;
  decision?: string;
  stage?: string;
  intent?: string;
  source?: string;
  mapping?: string;
  scope?: "" | "queue" | "map";
  sort?: string;
  direction?: "asc" | "desc";
  limit?: number;
  offset?: number;
  cluster?: string;
};

export async function fetchKeywordView(projectId: string, params: KeywordViewParams): Promise<KeywordViewResponse> {
  return request<KeywordViewResponse>(`/api/v1/projects/${encodeURIComponent(projectId)}/keywords/view?${queryString(params)}`);
}

export async function updateKeywords(projectId: string, keywords: string[], patch: KeywordPatch, baseRevision: string): Promise<{ updated: number; revision: string }> {
  return request(`/api/v1/projects/${encodeURIComponent(projectId)}/keywords`, {
    method: "PATCH",
    body: JSON.stringify({ keywords, patch, base_revision: baseRevision }),
  });
}

export async function fetchKeywordHandoff(projectId: string, keyword: string): Promise<KeywordHandoff> {
  return request<KeywordHandoff>(`/api/v1/projects/${encodeURIComponent(projectId)}/keywords/handoff?${queryString({ keyword })}`);
}

export async function collectKeywordDataForSeo(projectId: string, keyword: string): Promise<{ keyword: string; cost_usd: number; generated_at: string }> {
  return request(`/api/v1/projects/${encodeURIComponent(projectId)}/keywords/dataforseo`, {
    method: "POST",
    body: JSON.stringify({ keyword, location_code: 2840, language_code: "en", confirm: true }),
  });
}

export async function openCodex(): Promise<void> {
  await request("/api/v1/codex/open", { method: "POST", body: "{}" });
}

export async function fetchStatistics(projectId: string): Promise<StatisticsResponse> {
  return request<StatisticsResponse>(`/api/v1/projects/${encodeURIComponent(projectId)}/statistics`);
}

export async function createSeoChange(projectId: string, change: SeoChangeCreate): Promise<Record<string, unknown>> {
  return request(`/api/v1/projects/${encodeURIComponent(projectId)}/seo-changes`, { method: "POST", body: JSON.stringify(change) });
}

export async function fetchSeoChanges(projectId: string): Promise<SeoChangesResponse> {
  return request<SeoChangesResponse>(`/api/v1/projects/${encodeURIComponent(projectId)}/seo-changes`);
}

export async function updateSeoChangeStatus(projectId: string, changeId: string, status: string, note = ""): Promise<Record<string, unknown>> {
  return request(`/api/v1/projects/${encodeURIComponent(projectId)}/seo-changes/${encodeURIComponent(changeId)}/status`, { method: "PUT", body: JSON.stringify({ status, note }) });
}

export async function evaluateSeoChange(projectId: string, changeId: string): Promise<{ report: Record<string, unknown> }> {
  const started = await request<{ job: Job }>(`/api/v1/projects/${encodeURIComponent(projectId)}/seo-changes/${encodeURIComponent(changeId)}/evaluate-job`, { method: "POST", body: "{}" });
  for (let attempt = 0; attempt < 120; attempt += 1) {
    const job = (await fetchJobs(projectId)).find((item) => item.id === started.job.id);
    if (job?.status === "succeeded") {
      return request(`/api/v1/projects/${encodeURIComponent(projectId)}/seo-changes/${encodeURIComponent(changeId)}/outcome`);
    }
    if (job?.status === "failed" || job?.status === "cancelled") throw new Error(job.output || "Outcome evaluation failed.");
    await new Promise((resolve) => window.setTimeout(resolve, 500));
  }
  throw new Error("Outcome evaluation is still running; check the task panel.");
}

export async function updateTechnicalIssueStatus(projectId: string, fingerprint: string, status: string, owner = "", note = ""): Promise<Record<string, unknown>> {
  return request(`/api/v1/projects/${encodeURIComponent(projectId)}/tech-audit/issues/${encodeURIComponent(fingerprint)}/status`, { method: "PUT", body: JSON.stringify({ status, owner, note }) });
}

export async function updateTechAuditSchedule(projectId: string, schedule: TechAuditSchedule): Promise<TechAuditSchedule> {
  const payload = await request<{ schedule: TechAuditSchedule }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/tech-audit/schedule`,
    { method: "PUT", body: JSON.stringify(schedule) },
  );
  return payload.schedule;
}

export async function startAction(projectId: string, action: string, urls: string[] = []): Promise<Job> {
  const payload = await request<{ job: Job }>(`/api/v1/projects/${encodeURIComponent(projectId)}/actions`, {
    method: "POST",
    body: JSON.stringify({ action, ...(urls.length ? { urls } : {}) }),
  });
  return payload.job;
}

export async function startContentAction(projectId: string, action: ContentJobAction): Promise<Job> {
  const payload = await request<{ job: Job }>(`/api/v1/projects/${encodeURIComponent(projectId)}/content/actions`, {
    method: "POST",
    body: JSON.stringify(action),
  });
  return payload.job;
}

export async function updateContentStatus(
  projectId: string,
  itemId: string,
  status: string,
  note = "",
): Promise<{ item: ContentQueueItem; queue: ContentQueueSummary }> {
  const payload = await request<{ item: ContentQueueItem; queue: ContentQueueSummary }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/content/queue/${encodeURIComponent(itemId)}/status`,
    {
      method: "PUT",
      body: JSON.stringify({ status, note }),
    },
  );
  return payload;
}

export async function fetchGeoSheet(projectId: string): Promise<import("./types").GeoSheetView> {
  return request<import("./types").GeoSheetView>(`/api/v1/projects/${encodeURIComponent(projectId)}/geo`);
}

export async function fetchGeoMetrics(
  projectId: string,
  params: { set_id?: string; engine_id?: string } = {},
): Promise<import("./types").GeoMetricsView> {
  const query = queryString(params);
  return request<import("./types").GeoMetricsView>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/geo/metrics${query ? `?${query}` : ""}`,
  );
}

export async function saveGeoGrounding(
  projectId: string,
  grounding: Partial<import("./types").GeoGrounding>,
  baseRevision: string,
): Promise<import("./types").GeoSheetView> {
  return request(`/api/v1/projects/${encodeURIComponent(projectId)}/geo/grounding`, {
    method: "PUT",
    body: JSON.stringify({ ...grounding, base_revision: baseRevision }),
  });
}

export async function createGeoSet(
  projectId: string,
  input: { name: string; note?: string; goal?: import("./types").GeoSetGoal },
  baseRevision: string,
): Promise<import("./types").GeoSheetView> {
  return request(`/api/v1/projects/${encodeURIComponent(projectId)}/geo/sets`, {
    method: "POST",
    body: JSON.stringify({ ...input, base_revision: baseRevision }),
  });
}

export async function reorderGeoSets(
  projectId: string,
  setIds: string[],
  baseRevision: string,
): Promise<import("./types").GeoSheetView> {
  return request(`/api/v1/projects/${encodeURIComponent(projectId)}/geo/sets/order`, {
    method: "PUT",
    body: JSON.stringify({ set_ids: setIds, base_revision: baseRevision }),
  });
}

export async function updateGeoSet(
  projectId: string,
  setId: string,
  patch: { name?: string; note?: string; goal?: import("./types").GeoSetGoal },
  baseRevision: string,
): Promise<import("./types").GeoSheetView> {
  return request(`/api/v1/projects/${encodeURIComponent(projectId)}/geo/sets/${encodeURIComponent(setId)}`, {
    method: "PATCH",
    body: JSON.stringify({ ...patch, base_revision: baseRevision }),
  });
}

export async function deleteGeoSet(projectId: string, setId: string, baseRevision: string): Promise<import("./types").GeoSheetView> {
  const query = queryString({ base_revision: baseRevision });
  return request(`/api/v1/projects/${encodeURIComponent(projectId)}/geo/sets/${encodeURIComponent(setId)}?${query}`, { method: "DELETE" });
}

export async function createGeoQuestion(
  projectId: string,
  question: { text: string; family?: string; branded?: boolean; note?: string; set_id?: string },
  baseRevision: string,
): Promise<import("./types").GeoSheetView> {
  return request(`/api/v1/projects/${encodeURIComponent(projectId)}/geo/questions`, {
    method: "POST",
    body: JSON.stringify({ ...question, base_revision: baseRevision }),
  });
}

export async function updateGeoQuestion(
  projectId: string,
  questionId: string,
  patch: { text?: string; family?: string; branded?: boolean; note?: string; set_id?: string },
  baseRevision: string,
): Promise<import("./types").GeoSheetView> {
  return request(`/api/v1/projects/${encodeURIComponent(projectId)}/geo/questions/${encodeURIComponent(questionId)}`, {
    method: "PATCH",
    body: JSON.stringify({ ...patch, base_revision: baseRevision }),
  });
}

export async function deleteGeoQuestion(projectId: string, questionId: string, baseRevision: string): Promise<import("./types").GeoSheetView> {
  const query = queryString({ base_revision: baseRevision });
  return request(`/api/v1/projects/${encodeURIComponent(projectId)}/geo/questions/${encodeURIComponent(questionId)}?${query}`, { method: "DELETE" });
}

export async function reorderGeoQuestions(
  projectId: string,
  questionIds: string[],
  baseRevision: string,
  setId?: string,
): Promise<import("./types").GeoSheetView> {
  return request(`/api/v1/projects/${encodeURIComponent(projectId)}/geo/questions/order`, {
    method: "PUT",
    body: JSON.stringify({ question_ids: questionIds, set_id: setId, base_revision: baseRevision }),
  });
}

export async function createGeoEngine(
  projectId: string,
  engine: { label: string; url?: string; anonymous_default?: boolean; note?: string },
  baseRevision: string,
): Promise<import("./types").GeoSheetView> {
  return request(`/api/v1/projects/${encodeURIComponent(projectId)}/geo/engines`, {
    method: "POST",
    body: JSON.stringify({ ...engine, base_revision: baseRevision }),
  });
}

export async function updateGeoEngine(
  projectId: string,
  engineId: string,
  patch: { label?: string; url?: string; anonymous_default?: boolean; note?: string },
  baseRevision: string,
): Promise<import("./types").GeoSheetView> {
  return request(`/api/v1/projects/${encodeURIComponent(projectId)}/geo/engines/${encodeURIComponent(engineId)}`, {
    method: "PATCH",
    body: JSON.stringify({ ...patch, base_revision: baseRevision }),
  });
}

export async function deleteGeoEngine(projectId: string, engineId: string, baseRevision: string): Promise<import("./types").GeoSheetView> {
  const query = queryString({ base_revision: baseRevision });
  return request(`/api/v1/projects/${encodeURIComponent(projectId)}/geo/engines/${encodeURIComponent(engineId)}?${query}`, { method: "DELETE" });
}

export async function saveGeoObservation(
  projectId: string,
  input: import("./types").GeoObservationInput & { question_id: string; engine_id: string },
  baseRevision: string,
): Promise<import("./types").GeoSheetView> {
  return request(`/api/v1/projects/${encodeURIComponent(projectId)}/geo/observations`, {
    method: "PUT",
    body: JSON.stringify({ ...input, base_revision: baseRevision }),
  });
}

export async function deleteGeoObservation(projectId: string, questionId: string, engineId: string, baseRevision: string): Promise<import("./types").GeoSheetView> {
  const query = queryString({ base_revision: baseRevision });
  return request(
    `/api/v1/projects/${encodeURIComponent(projectId)}/geo/observations/${encodeURIComponent(questionId)}/${encodeURIComponent(engineId)}?${query}`,
    { method: "DELETE" },
  );
}

export async function fetchPlansBoard(projectId: string): Promise<import("./types").PlansBoardResponse> {
  return request(`/api/v1/projects/${encodeURIComponent(projectId)}/plans`);
}

export async function createPlan(
  projectId: string,
  input: import("./types").PlanCreateInput,
): Promise<{ ok: boolean; plan: import("./types").PlanRecord; items: import("./types").PlanItemRecord[]; revision: string }> {
  return request(`/api/v1/projects/${encodeURIComponent(projectId)}/plans`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function updatePlan(
  projectId: string,
  planId: string,
  patch: import("./types").PlanUpdateInput,
): Promise<{ ok: boolean; plan: import("./types").PlanRecord; revision: string }> {
  return request(`/api/v1/projects/${encodeURIComponent(projectId)}/plans/${encodeURIComponent(planId)}`, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
}

export async function deletePlan(
  projectId: string,
  planId: string,
  baseRevision?: string,
): Promise<{ ok: boolean; deleted_plan_id: string; deleted_items: number; revision: string }> {
  const query = queryString({ base_revision: baseRevision });
  return request(
    `/api/v1/projects/${encodeURIComponent(projectId)}/plans/${encodeURIComponent(planId)}${query ? `?${query}` : ""}`,
    { method: "DELETE" },
  );
}

export async function createPlanItem(
  projectId: string,
  input: import("./types").PlanItemCreateInput,
): Promise<{ ok: boolean; item: import("./types").PlanItemRecord; revision: string }> {
  return request(`/api/v1/projects/${encodeURIComponent(projectId)}/plans/items`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function updatePlanItem(
  projectId: string,
  itemId: string,
  patch: import("./types").PlanItemUpdateInput,
): Promise<{ ok: boolean; item: import("./types").PlanItemRecord; revision: string }> {
  return request(`/api/v1/projects/${encodeURIComponent(projectId)}/plans/items/${encodeURIComponent(itemId)}`, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
}

export async function deletePlanItem(
  projectId: string,
  itemId: string,
  baseRevision?: string,
): Promise<{ ok: boolean; deleted_item_id: string; revision: string }> {
  const query = queryString({ base_revision: baseRevision });
  return request(
    `/api/v1/projects/${encodeURIComponent(projectId)}/plans/items/${encodeURIComponent(itemId)}${query ? `?${query}` : ""}`,
    { method: "DELETE" },
  );
}

export async function fetchSearchUpdates(projectId: string): Promise<import("./types").SearchUpdatesResponse> {
  return request(`/api/v1/projects/${encodeURIComponent(projectId)}/search-updates`);
}

export async function syncSearchUpdates(
  projectId: string,
): Promise<import("./types").SearchUpdatesResponse & { synced_count: number; total_count: number }> {
  return request(`/api/v1/projects/${encodeURIComponent(projectId)}/search-updates/sync`, { method: "POST" });
}

export async function createSearchUpdate(
  projectId: string,
  input: { title: string; started_at: string; ended_at?: string | null; category?: string; url?: string; summary?: string },
): Promise<{ ok: boolean; event: import("./types").SearchUpdateRecord }> {
  return request(`/api/v1/projects/${encodeURIComponent(projectId)}/search-updates`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function deleteSearchUpdate(projectId: string, eventId: string): Promise<{ ok: boolean; deleted_event_id: string }> {
  return request(`/api/v1/projects/${encodeURIComponent(projectId)}/search-updates/${encodeURIComponent(eventId)}`, {
    method: "DELETE",
  });
}

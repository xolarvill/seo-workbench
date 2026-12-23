import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  configureGitBackup,
  deleteBingCredentials,
  deleteFeishuBinding,
  deleteFeishuCredentials,
  deleteGa4Profile,
  deleteGscProfile,
  disconnectGitBackupRemote,
  fetchBingIntegration,
  fetchBingSites,
  fetchClarityEvidence,
  fetchClarityIntegration,
  fetchDataForSeoIntegration,
  fetchFeishuChats,
  fetchFeishuIntegration,
  fetchGa4Properties,
  fetchGitBackupIntegration,
  fetchGoogleIntegration,
  fetchGscProperties,
  fetchShopifyIntegration,
  importGa4Credentials,
  importGscCredentials,
  previewGitBackupScope,
  pullGitBackup,
  pushGitBackup,
  reuseGoogleCredential,
  saveBingBinding,
  saveBingCredentials,
  saveCruxKey,
  saveDataForSeoCredentials,
  saveFeishuBinding,
  saveFeishuCredentials,
  saveGa4Binding,
  saveGscBinding,
  saveShopifyCrawlerAccess,
  saveShopifyCredentials,
  sendFeishuTestMessage,
  updateGitBackupScope,
  verifyBingConnection,
  verifyCruxKey,
  verifyFeishuConnection,
  verifyGitBackupRemote,
} from "../api/client";
import type { BingIntegration, DataForSeoIntegration, FeishuIntegration, GitBackupIntegration, GoogleIntegration, ShopifyIntegration } from "../api/types";
import { IntegrationsPage } from "../features/integrations/IntegrationsPage";

vi.mock("../api/client", async (importOriginal) => {
  const original = await importOriginal<typeof import("../api/client")>();
  return {
    ...original,
    configureGitBackup: vi.fn(),
    deleteBingCredentials: vi.fn(),
    deleteFeishuBinding: vi.fn(),
    deleteFeishuCredentials: vi.fn(),
    deleteGa4Profile: vi.fn(),
    deleteGscProfile: vi.fn(),
    disconnectGitBackupRemote: vi.fn(),
    fetchBingIntegration: vi.fn(),
    fetchBingSites: vi.fn(),
    fetchClarityIntegration: vi.fn(),
    fetchClarityEvidence: vi.fn(),
    fetchFeishuChats: vi.fn(),
    fetchFeishuIntegration: vi.fn(),
    fetchGitBackupIntegration: vi.fn(),
    fetchGoogleIntegration: vi.fn(),
    fetchDataForSeoIntegration: vi.fn(),
    fetchGa4Properties: vi.fn(),
    fetchGscProperties: vi.fn(),
    fetchShopifyIntegration: vi.fn(),
    importGa4Credentials: vi.fn(),
    importGscCredentials: vi.fn(),
    previewGitBackupScope: vi.fn(),
    pullGitBackup: vi.fn(),
    pushGitBackup: vi.fn(),
    reuseGoogleCredential: vi.fn(),
    saveBingBinding: vi.fn(),
    saveBingCredentials: vi.fn(),
    saveFeishuBinding: vi.fn(),
    saveFeishuCredentials: vi.fn(),
    saveShopifyCrawlerAccess: vi.fn(),
    saveCruxKey: vi.fn(),
    saveDataForSeoCredentials: vi.fn(),
    saveGa4Binding: vi.fn(),
    saveGscBinding: vi.fn(),
    saveShopifyCredentials: vi.fn(),
    sendFeishuTestMessage: vi.fn(),
    updateGitBackupScope: vi.fn(),
    verifyBingConnection: vi.fn(),
    verifyCruxKey: vi.fn(),
    verifyFeishuConnection: vi.fn(),
    verifyGitBackupRemote: vi.fn(),
  };
});

const emptyIntegration: GoogleIntegration = {
  access: "local_only",
  crux: { status: "needs_key", configured: false, source: "missing", removable: false },
  gsc: { status: "needs_auth", profiles: [], binding: null },
  ga4: { status: "needs_auth", configured: false, profiles: [], binding: null, removable: false },
  security: { secrets_returned: false, storage_mode: "0600", scope: "local runtime" },
};

const readyIntegration: GoogleIntegration = {
  ...emptyIntegration,
  crux: { status: "ready", configured: true, source: "private_file", removable: true },
  gsc: {
    status: "not_bound",
    profiles: [{ profile: "default", credential_type: "oauth", status: "ready", reusable: true, updated_at: "2026-07-28T08:00:00Z" }],
    binding: null,
  },
};

const emptyShopify: ShopifyIntegration = {
  access: "local_only",
  applicable: true,
  status: "needs_credentials",
  configured: false,
  source: "missing",
  shop_domain: null,
  shop_name: null,
  api_version: "2026-07",
  scopes: [],
  write_scope_count: 0,
  verified_at: null,
  removable: false,
  secret_visibility: "write_only",
  crawler_access: {
    configured: false,
    status: "missing",
    domain_host: "www.example.com",
    expires_at: null,
    signature_agent: null,
    removable: false,
    secret_visibility: "write_only",
  },
};

const emptyDataForSeo: DataForSeoIntegration = {
  access: "local_only",
  status: "needs_credentials",
  configured: false,
  source: "missing",
  verified_at: null,
  removable: false,
  secret_visibility: "write_only",
  transport: "rest_v3",
  billing: "metered",
};

const emptyBing: BingIntegration = {
  access: "local_only",
  status: "needs_credentials",
  configured: false,
  source: "missing",
  site_url: null,
  site_verified: false,
  sites: [],
  sites_count: 0,
  unverified_match: null,
  verified_at: null,
  removable: false,
  secret_visibility: "write_only",
  latest_evidence: null,
};

const emptyFeishu: FeishuIntegration = {
  access: "local_only",
  status: "needs_credentials",
  configured: false,
  source: "missing",
  domain: "feishu",
  app_id: null,
  bot_name: null,
  bot_open_id: null,
  chat_id: null,
  receive_id_type: null,
  chat_name: null,
  chats_warning: null,
  verified_at: null,
  removable: false,
  secret_visibility: "write_only",
};

const readyShopify: ShopifyIntegration = {
  ...emptyShopify,
  status: "ready",
  configured: true,
  source: "private_file",
  shop_domain: "example-store.myshopify.com",
  shop_name: "Example Store",
  scopes: ["read_content", "read_products"],
  verified_at: "2026-07-28T09:00:00Z",
  removable: true,
  crawler_access: {
    configured: true,
    status: "ready",
    domain_host: "www.example.com",
    expires_at: "2030-01-01T00:00:00Z",
    signature_agent: '"https://shopify.com"',
    removable: true,
    secret_visibility: "write_only",
  },
};

const inapplicableShopify: ShopifyIntegration = {
  ...emptyShopify,
  applicable: false,
  status: "not_applicable",
  crawler_access: { ...emptyShopify.crawler_access, status: "not_applicable" },
};

const emptyGitBackup: GitBackupIntegration = {
  access: "local_only",
  applicable: true,
  status: "not_configured",
  git_available: true,
  initialized: false,
  configured: false,
  remote_name: "origin",
  remote_url: null,
  branch: "main",
  scope: {
    profile: "curated",
    categories: {
      core: true,
      reports: true,
      content_text: true,
      curated_audits: true,
      content_media: false,
      raw_audits: false,
    },
    extra_excludes: [],
    extra_includes: [],
    max_file_mb: 50,
  },
  categories: [
    { id: "core", label: "Core project context", description: "project.json and strategy", locked: true },
    { id: "reports", label: "Reports & presentations", description: "reports/", locked: false },
    { id: "content_text", label: "Content text & pipeline", description: "draft markdown", locked: false },
    { id: "curated_audits", label: "Curated audits & metrics", description: "latest summaries", locked: false },
    { id: "content_media", label: "Media & binary assets", description: "assets and uploads", locked: false },
    { id: "raw_audits", label: "Raw crawl & full audit dumps", description: "raw dumps", locked: false },
  ],
  presets: ["curated", "reports-only", "full", "custom"],
  changes: { clean: true, staged: 0, modified: 0, untracked: 0, total: 0, sample: [] },
  sync: { ahead: 0, behind: 0, has_upstream: false, head_commit: null, head_subject: null, head_committed_at: null },
  safety: { runtime_ignored: true, forbidden_tracked: [], tracked_ignored_count: 0, tracked_ignored_sample: [] },
  timestamps: { last_verified_at: null, last_push_at: null, last_pull_at: null, last_error: null },
  security: { forced_exclusions: [".runtime/", "**/.runtime/", ".env", ".env.*"], credential_storage: "external_git_config" },
  preview: {
    scope: {
      profile: "curated",
      categories: {
        core: true,
        reports: true,
        content_text: true,
        curated_audits: true,
        content_media: false,
        raw_audits: false,
      },
      extra_excludes: [],
      extra_includes: [],
      max_file_mb: 50,
    },
    eligible_files: 12,
    eligible_bytes: 24576,
    ignored_files: 40,
    ignored_bytes: 104857600,
    oversized_files: [],
    category_breakdown: [],
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(fetchGoogleIntegration).mockResolvedValue(emptyIntegration);
  vi.mocked(fetchShopifyIntegration).mockResolvedValue(emptyShopify);
  vi.mocked(fetchBingIntegration).mockResolvedValue(emptyBing);
  vi.mocked(fetchDataForSeoIntegration).mockResolvedValue(emptyDataForSeo);
  vi.mocked(fetchFeishuIntegration).mockResolvedValue(emptyFeishu);
  vi.mocked(fetchFeishuChats).mockResolvedValue({ chats: [], warning: null, integration: emptyFeishu });
  vi.mocked(fetchGitBackupIntegration).mockResolvedValue(emptyGitBackup);
  vi.mocked(fetchGscProperties).mockResolvedValue([]);
  vi.mocked(fetchGa4Properties).mockResolvedValue([]);
  vi.mocked(fetchClarityIntegration).mockResolvedValue({ configured: false, status: "needs_config", runtime_ready: true, credential_verified: false, identity_verified: false });
  vi.mocked(fetchClarityEvidence).mockResolvedValue({ collection_status: "not_collected" });
});

describe("SEO integrations page", () => {
  it("preserves the Clarity query across evidence watcher refreshes", async () => {
    const { rerender } = render(<IntegrationsPage projectId="store" refreshKey={0} onRunAction={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: /^Configure Clarity/ }));
    expect(screen.queryByRole("link", { name: "Open Brave Search URL submission in a new tab" })).toBeNull();
    const question = await screen.findByLabelText("Clarity question");
    fireEvent.change(question, { target: { value: "Mobile sessions" } });
    rerender(<IntegrationsPage projectId="store" refreshKey={1} onRunAction={vi.fn()} />);
    expect((screen.getByLabelText("Clarity question") as HTMLInputElement).value).toBe("Mobile sessions");
  });
  it("connects Bing Webmaster Tools, auto-binds verified site, and triggers collection without exposing the key", async () => {
    const onRunAction = vi.fn().mockResolvedValue(undefined);
    const connectedBing: BingIntegration = {
      ...emptyBing,
      status: "ready",
      configured: true,
      source: "private_file",
      site_url: "https://www.example.com/",
      site_verified: true,
      sites: [
        { site_url: "https://www.example.com/", is_verified: true },
        { site_url: "https://example.com/", is_verified: true },
      ],
      sites_count: 2,
      verified_at: "2026-11-24T08:00:00Z",
      removable: true,
    };
    vi.mocked(saveBingCredentials).mockResolvedValue(connectedBing);
    vi.mocked(saveBingBinding).mockResolvedValue({ ...connectedBing, site_url: "https://example.com/" });

    render(<IntegrationsPage projectId="store" refreshKey={0} onRunAction={onRunAction} />);

    fireEvent.click(await screen.findByRole("button", { name: /^Configure Bing Webmaster Tools/ }));
    expect(await screen.findByRole("heading", { name: "Bing Webmaster Tools" })).toBeTruthy();
    expect(screen.getByText(/Setup guide · 3 steps/)).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Bing API key"), { target: { value: "bing-secret-xyz" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify and connect" }));

    expect(saveBingCredentials).toHaveBeenCalledWith("store", "bing-secret-xyz");
    expect(await screen.findByText("Bing Webmaster API key verified and stored. The value will not be shown again.")).toBeTruthy();
    expect(screen.queryByDisplayValue("bing-secret-xyz")).toBeNull();

    fireEvent.change(screen.getByLabelText("Bing Webmaster site"), { target: { value: "https://example.com/" } });
    fireEvent.click(screen.getByRole("button", { name: "Update bound site" }));
    expect(saveBingBinding).toHaveBeenCalledWith("store", "https://example.com/");

    fireEvent.click(await screen.findByRole("button", { name: "Collect Bing evidence" }));
    expect(onRunAction).toHaveBeenCalledWith("bing");
  });

  it("verifies and stores a write-only Shopify Admin API token", async () => {
    vi.mocked(saveShopifyCredentials).mockResolvedValue(readyShopify);
    render(<IntegrationsPage projectId="store" refreshKey={0} onRunAction={vi.fn()} />);

    fireEvent.click(await screen.findByRole("button", { name: /^Configure Shopify/ }));
    expect(await screen.findByRole("heading", { name: "Shopify Admin API" })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Shopify shop domain"), { target: { value: "example-store.myshopify.com" } });
    fireEvent.change(screen.getByLabelText("Admin API access token"), { target: { value: "shpat_private_token" } });
    fireEvent.click(screen.getByRole("button", { name: "Connect Shopify" }));

    expect(saveShopifyCredentials).toHaveBeenCalledWith("store", "example-store.myshopify.com", "shpat_private_token");
    expect(await screen.findByText("Shopify Admin API connected. The access token will not be shown again.")).toBeTruthy();
    expect(screen.queryByDisplayValue("shpat_private_token")).toBeNull();
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Example Store")).toBeTruthy();
    expect(within(dialog).getByText("Read scopes only")).toBeTruthy();
  });

  it("stores Shopify Web Bot Auth without displaying the signature", async () => {
    vi.mocked(saveShopifyCrawlerAccess).mockResolvedValue(readyShopify);
    render(<IntegrationsPage projectId="store" refreshKey={0} onRunAction={vi.fn()} />);

    fireEvent.click(await screen.findByRole("button", { name: /^Configure Crawler signature/ }));
    expect(await screen.findByRole("heading", { name: "Signed storefront crawl" })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Crawler Signature"), { target: { value: "sig1=:private:" } });
    fireEvent.change(screen.getByLabelText("Crawler Signature-Input"), { target: { value: 'sig1=("@authority");expires=4102444800' } });
    fireEvent.change(screen.getByLabelText("Crawler access expiration"), { target: { value: "2030-01-01T00:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Save crawler signature" }));

    expect(saveShopifyCrawlerAccess).toHaveBeenCalledWith(
      "store",
      "www.example.com",
      "sig1=:private:",
      'sig1=("@authority");expires=4102444800',
      '"https://shopify.com"',
      expect.any(String),
    );
    expect(await screen.findByText("Shopify Crawler Access saved. The signature will not be shown again.")).toBeTruthy();
    expect(screen.queryByDisplayValue("sig1=:private:")).toBeNull();
  });

  it("stores a write-only CrUX key and verifies it inline", async () => {
    vi.mocked(saveCruxKey).mockResolvedValue(readyIntegration);
    vi.mocked(verifyCruxKey).mockResolvedValue({
      verified: true,
      has_data: false,
      origin: "https://example.com",
      detail: "CrUX API key verified. The API is enabled, though this origin currently has no CrUX field record.",
    });
    render(<IntegrationsPage projectId="store" projectUrl="https://example.com" refreshKey={0} onRunAction={vi.fn()} />);

    expect(await screen.findByRole("heading", { name: "SEO integrations" })).toBeTruthy();
    expect(fetchDataForSeoIntegration).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /^Configure CrUX/ }));
    expect(await screen.findByText("Needs key")).toBeTruthy();
    expect(screen.getByText(/Setup guide · 3 steps/)).toBeTruthy();

    fireEvent.change(screen.getByLabelText("API key"), { target: { value: "private-crux-key" } });
    fireEvent.click(screen.getByRole("button", { name: "Store key" }));

    expect(saveCruxKey).toHaveBeenCalledWith("store", "private-crux-key");
    expect(await screen.findByText("CrUX key stored. The value will not be shown again.")).toBeTruthy();
    expect(screen.queryByDisplayValue("private-crux-key")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Test API key" }));
    expect(verifyCruxKey).toHaveBeenCalledWith("store");
    expect(await screen.findByText(/CrUX API key verified\./)).toBeTruthy();
  });

  it("auto-detects GSC credential JSON, rejects Web OAuth, auto-loads properties, and binds best match", async () => {
    const desktopJson = { installed: { client_id: "cid", client_secret: "csec", project_id: "demo-seo" } };
    const afterImport: GoogleIntegration = {
      ...emptyIntegration,
      gsc: {
        status: "not_bound",
        profiles: [{ profile: "demo-seo", credential_type: "oauth", status: "ready", reusable: true, updated_at: "2026-07-28T08:00:00Z" }],
        binding: null,
      },
    };
    vi.mocked(importGscCredentials).mockResolvedValue(afterImport);
    vi.mocked(fetchGscProperties).mockResolvedValue([
      { site_url: "https://other.example.net/", permission_level: "siteOwner" },
      { site_url: "sc-domain:example.com", permission_level: "siteOwner" },
    ]);
    vi.mocked(saveGscBinding).mockResolvedValue({
      ...afterImport,
      gsc: {
        ...afterImport.gsc,
        status: "ready",
        binding: { profile: "demo-seo", property: "sc-domain:example.com", permission_level: "siteOwner" },
      },
    });
    vi.mocked(deleteGscProfile).mockResolvedValue(emptyIntegration);

    render(<IntegrationsPage projectId="store" projectUrl="https://www.example.com/" refreshKey={0} onRunAction={vi.fn()} />);

    fireEvent.click(await screen.findByRole("button", { name: /^Configure Search Console/ }));
    const fileInput = await screen.findByLabelText("Search Console credential JSON");

    // Rejects Web OAuth JSON immediately before submitting.
    const webFile = new File([JSON.stringify({ web: { client_id: "web-id" } })], "web.json", { type: "application/json" });
    fireEvent.change(fileInput, { target: { files: [webFile] } });
    expect(await screen.findByText(/Web application OAuth file/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Select credential JSON" }) as HTMLButtonElement).disabled).toBe(true);

    // Accepts Desktop OAuth JSON without manual credential-type dropdown or profile typing.
    const desktopFile = new File([JSON.stringify(desktopJson)], "desktop.json", { type: "application/json" });
    fireEvent.change(fileInput, { target: { files: [desktopFile] } });
    expect(await screen.findByText("Desktop OAuth")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Sign in with Google" }));

    await waitFor(() => {
      expect(importGscCredentials).toHaveBeenCalledWith("store", "demo-seo", "oauth", desktopJson);
    });
    expect(await screen.findByText("Google OAuth profile connected.")).toBeTruthy();

    // Properties auto-load and pre-select covering sc-domain:example.com over https://other.example.net/.
    await waitFor(() => {
      expect(fetchGscProperties).toHaveBeenCalledWith("store", "demo-seo");
    });
    const propertySelect = await screen.findByLabelText("Search Console property") as HTMLSelectElement;
    expect(propertySelect.value).toBe("sc-domain:example.com");
    expect(screen.getByText(/other\.example\.net\/ · siteOwner \(outside project URL\)/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Bind property" }));
    expect(saveGscBinding).toHaveBeenCalledWith("store", "demo-seo", "sc-domain:example.com");
    expect(await screen.findByText("Search Console property bound to this project.")).toBeTruthy();
  });

  it("supports GA4 Desktop OAuth, 1-click GSC reuse, profile/property switching without snap-back, and deletion", async () => {
    const twoProfileGa4: GoogleIntegration = {
      ...readyIntegration,
      ga4: {
        status: "ready",
        configured: true,
        removable: true,
        profiles: [
          { profile: "ga4-main", credential_type: "oauth", status: "ready", reusable: true, updated_at: "2026-07-28T08:00:00Z" },
          { profile: "ga4-sa", credential_type: "service_account", principal: "seo@example.iam.gserviceaccount.com", status: "ready", reusable: true, updated_at: "2026-07-28T09:00:00Z" },
        ],
        binding: { profile: "ga4-main", property: "111", display_name: "Old Store" },
      },
    };
    vi.mocked(fetchGoogleIntegration).mockResolvedValue(twoProfileGa4);
    vi.mocked(fetchGa4Properties)
      .mockResolvedValueOnce([
        { property_id: "111", display_name: "Old Store", account_id: "1", account_name: "Main" },
        { property_id: "112", display_name: "Backup Store", account_id: "1", account_name: "Main" },
      ])
      .mockResolvedValueOnce([
        { property_id: "222", display_name: "Store Prod", account_id: "2", account_name: "Prod" },
      ]);
    vi.mocked(reuseGoogleCredential).mockResolvedValue(twoProfileGa4);
    vi.mocked(importGa4Credentials).mockResolvedValue(twoProfileGa4);
    vi.mocked(saveGa4Binding).mockResolvedValue({
      ...twoProfileGa4,
      ga4: {
        ...twoProfileGa4.ga4,
        binding: { profile: "ga4-sa", property: "222", display_name: "Store Prod" },
      },
    });
    vi.mocked(deleteGa4Profile).mockResolvedValue(readyIntegration);
    vi.spyOn(window, "confirm").mockReturnValue(true);

    render(<IntegrationsPage projectId="store" projectUrl="https://example.com" projectName="Store" refreshKey={0} onRunAction={vi.fn()} />);

    fireEvent.click(await screen.findByRole("button", { name: /^Configure GA4/ }));
    expect(await screen.findByText("Already connected in Search Console")).toBeTruthy();

    // Auto-loaded bound property 111 for ga4-main.
    const propSelect = await screen.findByLabelText("GA4 property") as HTMLSelectElement;
    await waitFor(() => {
      expect(propSelect.value).toBe("111");
    });

    // Switch GA4 property to 112 and confirm it does NOT snap back to 111.
    fireEvent.change(propSelect, { target: { value: "112" } });
    expect(propSelect.value).toBe("112");

    // Switch GA4 profile to ga4-sa and confirm it stays on ga4-sa and loads 222.
    const profileSelect = screen.getByLabelText("GA4 auth profile") as HTMLSelectElement;
    fireEvent.change(profileSelect, { target: { value: "ga4-sa" } });
    expect(profileSelect.value).toBe("ga4-sa");
    await waitFor(() => {
      expect(fetchGa4Properties).toHaveBeenCalledWith("store", "ga4-sa");
      expect(propSelect.value).toBe("222");
    });

    // 1-click reuse from GSC profile 'default'.
    fireEvent.click(screen.getByRole("button", { name: "Authorize with default" }));
    await waitFor(() => {
      expect(reuseGoogleCredential).toHaveBeenCalledWith("store", "ga4", "default");
    });

    // Desktop OAuth upload in GA4 auto-detects and submits kind 'oauth'.
    const ga4FileInput = screen.getByLabelText("GA4 credential JSON");
    const desktopJson = { installed: { client_id: "cid2", client_secret: "csec2", project_id: "ga4-proj" } };
    fireEvent.change(ga4FileInput, {
      target: { files: [new File([JSON.stringify(desktopJson)], "ga4-desktop.json", { type: "application/json" })] },
    });
    expect(await screen.findByText("Desktop OAuth")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Sign in with Google" }));
    await waitFor(() => {
      expect(importGa4Credentials).toHaveBeenCalledWith("store", "ga4-proj", desktopJson, "oauth");
    });

    // Delete unbound GA4 profile ga4-sa from Stored profiles ledger.
    fireEvent.click(screen.getByRole("button", { name: "Delete ga4-sa profile" }));
    await waitFor(() => {
      expect(deleteGa4Profile).toHaveBeenCalledWith("store", "ga4-sa");
    });
  });

  it("uses the shared success tone for ready integrations", async () => {
    vi.mocked(fetchShopifyIntegration).mockResolvedValue(readyShopify);
    render(<IntegrationsPage projectId="store" refreshKey={0} onRunAction={vi.fn()} />);

    const readyPills = await screen.findAllByText("Ready", { selector: ".statusPill" });
    expect(readyPills).toHaveLength(2);
    expect(readyPills.every((pill) => pill.getAttribute("data-tone") === "success")).toBe(true);
  });

  it("opens one source configuration in a dialog and closes it", async () => {
    render(<IntegrationsPage projectId="store" refreshKey={0} onRunAction={vi.fn()} />);

    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(await screen.findByRole("button", { name: /^Configure Shopify/ }));

    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Shopify Admin API" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Signed storefront crawl" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Close configuration" }));
    expect(await screen.findByRole("button", { name: /^Configure Shopify/ })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("lists the Shopify sources in core and explains a non-Shopify project", async () => {
    vi.mocked(fetchShopifyIntegration).mockResolvedValue(inapplicableShopify);
    render(<IntegrationsPage projectId="store" refreshKey={0} onRunAction={vi.fn()} />);

    const shopifyCard = await screen.findByRole("button", { name: /^Configure Shopify\./ });
    expect(screen.getByRole("button", { name: /^Configure Crawler signature\./ })).toBeTruthy();
    expect(screen.getAllByText("Not applicable", { selector: ".statusPill" })).toHaveLength(2);

    fireEvent.click(shopifyCard);
    expect(await screen.findByText(/not registered as a Shopify store/)).toBeTruthy();
    expect(screen.queryByLabelText("Admin API access token")).toBeNull();
  });

  it("stores DataForSEO credentials from the optional providers tab without displaying them", async () => {
    vi.mocked(saveDataForSeoCredentials).mockResolvedValue({
      ...emptyDataForSeo,
      status: "ready",
      configured: true,
      source: "private_file",
      removable: true,
      verified_at: "2026-08-19T08:00:00Z",
    });
    render(<IntegrationsPage projectId="store" refreshKey={0} section="optional" onRunAction={vi.fn()} />);

    const adsLink = await screen.findByRole("link", { name: "Open Google Ads in a new tab" });
    expect(adsLink.getAttribute("href")).toBe("https://ads.google.com/");
    expect(adsLink.getAttribute("target")).toBe("_blank");
    const braveLink = screen.getByRole("link", { name: "Open Brave Search URL submission in a new tab" });
    expect(braveLink.getAttribute("href")).toBe("https://search.brave.com/submit-url");
    expect(braveLink.getAttribute("target")).toBe("_blank");
    expect(braveLink.getAttribute("rel")).toBe("noreferrer");
    fireEvent.click(await screen.findByRole("button", { name: /^Configure DataForSEO/ }));
    expect(screen.queryByRole("button", { name: /^Configure Clarity/ })).toBeNull();
    expect(await screen.findByRole("heading", { name: "DataForSEO" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Google Search Console" })).toBeNull();
    fireEvent.change(screen.getByLabelText("DataForSEO API login"), { target: { value: "api@example.com" } });
    fireEvent.change(screen.getByLabelText("DataForSEO API password"), { target: { value: "private-password" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify and store" }));

    expect(saveDataForSeoCredentials).toHaveBeenCalledWith("store", "api@example.com", "private-password");
    expect(await screen.findByText("DataForSEO credentials verified and stored. The values will not be shown again.")).toBeTruthy();
    expect(screen.queryByDisplayValue("api@example.com")).toBeNull();
    expect(screen.queryByDisplayValue("private-password")).toBeNull();
  });

  it("configures Feishu app credentials, binds a discovered chat, and delivers a test message in optional providers", async () => {
    const configuredFeishu: FeishuIntegration = {
      ...emptyFeishu,
      status: "not_bound",
      configured: true,
      source: "private_file",
      app_id: "cli_test123",
      bot_name: "SEO Bot",
      verified_at: "2026-11-24T08:00:00Z",
      removable: true,
    };
    const boundFeishu: FeishuIntegration = {
      ...configuredFeishu,
      status: "ready",
      chat_id: "oc_group123",
      receive_id_type: "chat_id",
      chat_name: "SEO Review",
    };
    vi.mocked(saveFeishuCredentials).mockResolvedValue(configuredFeishu);
    vi.mocked(fetchFeishuChats).mockResolvedValue({
      chats: [{ chat_id: "oc_group123", name: "SEO Review", chat_mode: "group" }],
      warning: null,
      integration: configuredFeishu,
    });
    vi.mocked(saveFeishuBinding).mockResolvedValue(boundFeishu);
    vi.mocked(sendFeishuTestMessage).mockResolvedValue({ ok: true, message_id: "om_test_999", chat_id: "oc_group123" });

    render(<IntegrationsPage projectId="store" refreshKey={0} section="optional" onRunAction={vi.fn()} />);

    expect(await screen.findByRole("button", { name: /^Configure DataForSEO/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open Google Ads in a new tab" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open Brave Search URL submission in a new tab" })).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: /^Configure Feishu \/ Lark/ }));

    expect(await screen.findByRole("heading", { name: "Feishu / Lark" })).toBeTruthy();
    expect(screen.getByText(/Setup guide · App ID/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("App ID"), { target: { value: "cli_test123" } });
    fireEvent.change(screen.getByLabelText("App Secret"), { target: { value: "feishu-secret-xyz" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify and connect" }));

    expect(saveFeishuCredentials).toHaveBeenCalledWith("store", "cli_test123", "feishu-secret-xyz", "feishu");
    expect(await screen.findByText("Feishu app credentials verified and stored.")).toBeTruthy();
    expect(screen.queryByDisplayValue("feishu-secret-xyz")).toBeNull();

    const chatSelect = await screen.findByLabelText("Discovered group chat");
    await waitFor(() => expect(within(chatSelect).getByText("SEO Review (oc_group123)")).toBeTruthy());
    fireEvent.change(chatSelect, { target: { value: "oc_group123" } });
    expect((screen.getByLabelText("Session ID") as HTMLInputElement).value).toBe("oc_group123");

    fireEvent.click(screen.getByRole("button", { name: "Bind session" }));
    expect(saveFeishuBinding).toHaveBeenCalledWith("store", "oc_group123", "SEO Review");
    expect(await screen.findByText("Feishu session bound to this project.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Send test message" }));
    expect(sendFeishuTestMessage).toHaveBeenCalledWith("store");
    expect(await screen.findByText("Test message delivered (message ID: om_test_999).")).toBeTruthy();
  });

  it("configures Git Backup, updates granularity scope, pushes, and pulls", async () => {
    const connectedBackup: GitBackupIntegration = {
      ...emptyGitBackup,
      status: "needs_sync",
      initialized: true,
      configured: true,
      remote_url: "git@github.com:org/store-seo.git",
      changes: { clean: false, staged: 0, modified: 1, untracked: 2, total: 3, sample: ["reports/w50.md"] },
    };
    const syncedBackup: GitBackupIntegration = {
      ...connectedBackup,
      status: "ready",
      changes: { clean: true, staged: 0, modified: 0, untracked: 0, total: 0, sample: [] },
      sync: { ...connectedBackup.sync, head_commit: "abc1234", head_subject: "Weekly backup" },
    };
    vi.mocked(configureGitBackup).mockResolvedValue(connectedBackup);
    vi.mocked(updateGitBackupScope).mockResolvedValue({
      ok: true,
      pruned_files: [],
      integration: {
        ...connectedBackup,
        scope: {
          ...connectedBackup.scope,
          profile: "reports-only",
          categories: {
            core: true,
            reports: true,
            content_text: false,
            curated_audits: false,
            content_media: false,
            raw_audits: false,
          },
        },
      },
    });
    vi.mocked(pushGitBackup).mockResolvedValue({
      ok: true,
      committed: true,
      pushed: true,
      commit: "abc1234",
      changed_count: 3,
      integration: syncedBackup,
    });
    vi.mocked(pullGitBackup).mockResolvedValue({
      ok: true,
      pulled: true,
      integration: syncedBackup,
    });

    render(<IntegrationsPage projectId="store" refreshKey={0} section="optional" onRunAction={vi.fn()} />);

    fireEvent.click(await screen.findByRole("button", { name: /^Configure Git Backup/ }));
    expect(await screen.findByRole("heading", { name: "Git Backup" })).toBeTruthy();
    expect(screen.getByText(/Eligible: 12 files/)).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Remote repository URL"), {
      target: { value: "git@github.com:org/store-seo.git" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Initialize & connect" }));
    await waitFor(() => expect(configureGitBackup).toHaveBeenCalledWith("store", expect.objectContaining({
      remote_url: "git@github.com:org/store-seo.git",
      branch: "main",
      profile: "curated",
    })));
    expect(await screen.findByText("Git backup configuration saved.")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Backup preset"), { target: { value: "reports-only" } });
    fireEvent.click(screen.getByRole("button", { name: "Save scope" }));
    await waitFor(() => expect(updateGitBackupScope).toHaveBeenCalledWith("store", expect.objectContaining({
      profile: "reports-only",
    })));
    expect(await screen.findByText("Backup scope saved.")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Backup commit message"), { target: { value: "Weekly backup" } });
    fireEvent.click(screen.getByRole("button", { name: "Backup & push" }));
    await waitFor(() => expect(pushGitBackup).toHaveBeenCalledWith("store", {
      message: "Weekly backup",
      push: true,
    }));
    expect(await screen.findByText("Backed up and pushed commit abc1234 (3 files).")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Pull updates" }));
    await waitFor(() => expect(pullGitBackup).toHaveBeenCalledWith("store"));
    expect(await screen.findByText("Pulled latest updates from remote backup repository.")).toBeTruthy();
  });

  it("shows not applicable notice for the default project", async () => {
    vi.mocked(fetchGitBackupIntegration).mockResolvedValue({
      ...emptyGitBackup,
      applicable: false,
      status: "not_applicable",
    });

    render(<IntegrationsPage projectId="default" refreshKey={0} section="optional" onRunAction={vi.fn()} />);

    fireEvent.click(await screen.findByRole("button", { name: /^Configure Git Backup/ }));
    expect(await screen.findByText("Not available for the default project.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Backup & push" })).toBeNull();
  });
});

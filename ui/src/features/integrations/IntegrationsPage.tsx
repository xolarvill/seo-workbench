import {
  ArrowUpRight,
  Check,
  CircleAlert,
  ExternalLink,
  KeyRound,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";

import adsLogo from "../../assets/brands/ads.svg";
import bingLogo from "../../assets/brands/bing.png";
import braveLogo from "../../assets/brands/brave.svg";
import chromeLogo from "../../assets/brands/chrome.svg";
import clarityLogo from "../../assets/brands/clarity.png";
import dataForSeoLogo from "../../assets/brands/dataforseo.png";
import feishuLogo from "../../assets/brands/feishu.svg";
import ga4Logo from "../../assets/brands/ga4.svg";
import gitLogo from "../../assets/brands/git.svg";
import gscLogo from "../../assets/brands/gsc.png";
import shopifyLogo from "../../assets/brands/shopify.svg";
import {
  ApiError,
  configureGitBackup,
  deleteBingCredentials,
  deleteCruxKey,
  deleteDataForSeoCredentials,
  deleteFeishuBinding,
  deleteFeishuCredentials,
  deleteGa4Binding,
  deleteGa4Profile,
  deleteGscBinding,
  deleteGscProfile,
  deleteShopifyCredentials,
  deleteShopifyCrawlerAccess,
  disconnectGitBackupRemote,
  fetchBingIntegration,
  fetchBingSites,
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
  saveShopifyCredentials,
  saveShopifyCrawlerAccess,
  sendFeishuTestMessage,
  updateGitBackupScope,
  verifyBingConnection,
  verifyCruxKey,
  verifyFeishuConnection,
  verifyGitBackupRemote,
  verifyShopifyCredentials,
} from "../../api/client";
import type { BingIntegration, ClarityIntegration, DataForSeoIntegration, FeishuIntegration, GitBackupIntegration, GoogleIntegration, ShopifyIntegration } from "../../api/types";
import { confirmAction } from "../../components/ActionButton";
import { Drawer } from "../../components/Drawer";
import { StatusPill, statusLabel, statusTone, type StatusTone } from "../../components/StatusPill";
import type { ConnectionSection } from "../../components/AppShell";
import { cn } from "../../lib/utils";
import styles from "./IntegrationsPage.module.css";
import { BingPanel } from "./BingPanel";
import { ClarityPanel } from "./ClarityPanel";
import { FeishuPanel } from "./FeishuPanel";
import { GitBackupPanel } from "./GitBackupPanel";
import { CruxPanel, Ga4Panel, GscPanel } from "./GooglePanels";


function messageFrom(error: unknown): string {
  if (error instanceof ApiError && typeof error.detail === "string") return error.detail;
  if (error instanceof Error) return error.message;
  return "The integration request could not be completed.";
}

type ProviderId = "shopify" | "shopify-crawler" | "crux" | "gsc" | "bing" | "ga4" | "dataforseo" | "clarity" | "feishu" | "git-backup";

type ProviderEntry = {
  id: ProviderId;
  label: string;
  subtitle: string;
  meta: string;
  status?: string | null;
  logo: string;
  planned?: boolean;
};

type ExternalLinkEntry = {
  href: string;
  ariaLabel: string;
  label: string;
  subtitle: string;
  meta: string;
  logo: string;
};

const optionalExternalLinks: ExternalLinkEntry[] = [
  {
    href: "https://ads.google.com/",
    ariaLabel: "Open Google Ads in a new tab",
    label: "Google Ads",
    subtitle: "Keyword and campaign data",
    meta: "ads.google.com",
    logo: adsLogo,
  },
  {
    href: "https://search.brave.com/submit-url",
    ariaLabel: "Open Brave Search URL submission in a new tab",
    label: "Brave Search",
    subtitle: "Manual URL submission",
    meta: "search.brave.com/submit-url",
    logo: braveLogo,
  },
];

function BrandMark({ src, size }: { src: string; size: number }) {
  return <img className={styles.brandMark} src={src} alt="" width={size} height={size} decoding="async" />;
}

function sourceStatus(value?: string | null): { label: string; tone: StatusTone } | null {
  if (!value) return null;
  const text = value.trim().toLowerCase().replaceAll(" ", "_");
  const tone = statusTone(value, "evidence");
  if (tone === "success") return { label: "Ready", tone };
  if (tone === "danger") return { label: "Invalid", tone };
  if (tone === "warning") return { label: "Needs setup", tone };
  if (text === "not_applicable") return { label: "Not applicable", tone: "neutral" };
  if (tone === "neutral" || ["needs_credentials", "missing", "not_configured", "not_set_up"].includes(text)) return { label: "Not set up", tone: "neutral" };
  return { label: "Check status", tone };
}

function SourceCard({ provider, index, onOpen }: { provider: ProviderEntry; index: number; onOpen: () => void }) {
  const summary = sourceStatus(provider.status);
  const badge = summary
    ? <StatusPill value={summary.label} tone={summary.tone} />
    : provider.planned
      ? <StatusPill value="Planned" tone="neutral" />
      : null;
  return (
    <button
      type="button"
      className={styles.card}
      style={{ animationDelay: `${index * 40}ms` }}
      aria-haspopup="dialog"
      aria-label={provider.planned ? `${provider.label}. Planned` : `Configure ${provider.label}${summary ? `. ${summary.label}` : ""}`}
      aria-describedby={`source-meta-${provider.id}`}
      onClick={onOpen}
      onPointerMove={(event) => {
        const rect = event.currentTarget.getBoundingClientRect();
        event.currentTarget.style.setProperty("--mx", `${event.clientX - rect.left}px`);
        event.currentTarget.style.setProperty("--my", `${event.clientY - rect.top}px`);
      }}
    >
      <span className={styles.cardTop}>
        <span className={styles.cardIcon}><BrandMark src={provider.logo} size={20} /></span>
        {badge}
      </span>
      <span className={styles.cardText}>
        <strong className={styles.cardTitle}>{provider.label}</strong>
        <span className={styles.cardSubtitle}>{provider.subtitle}</span>
        <span id={`source-meta-${provider.id}`} className={styles.cardMeta}>{provider.meta}</span>
      </span>
      <span className={styles.cardFoot}>
        <span className={styles.cardAction}><span>{provider.planned ? "Coming soon" : "Configure"}</span><ArrowUpRight aria-hidden="true" size={14} /></span>
      </span>
    </button>
  );
}

function Status({ value }: { value: string }) {
  return <StatusPill value={statusLabel(value)} tone={statusTone(value, "evidence")} />;
}

function formatDate(value?: string | null): string {
  if (!value) return "Not recorded";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

function dateTimeLocal(value?: string | null): string {
  return value ? new Date(value).toISOString().slice(0, 16) : "";
}

type Props = {
  projectId: string;
  projectUrl?: string;
  projectName?: string;
  refreshKey: number;
  section?: ConnectionSection;
  onRunAction: (action: "crux" | "gsc" | "ga4" | "bing") => Promise<void>;
};

export function IntegrationsPage({ projectId, projectUrl, projectName, refreshKey, section = "core", onRunAction }: Props) {
  const [integration, setIntegration] = useState<GoogleIntegration | null>(null);
  const [shopify, setShopify] = useState<ShopifyIntegration | null>(null);
  const [bing, setBing] = useState<BingIntegration | null>(null);
  const [dataForSeo, setDataForSeo] = useState<DataForSeoIntegration | null>(null);
  const [feishu, setFeishu] = useState<FeishuIntegration | null>(null);
  const [gitBackup, setGitBackup] = useState<GitBackupIntegration | null>(null);
  const [clarity, setClarity] = useState<ClarityIntegration | null>(null);
  const [selectedProvider, setSelectedProvider] = useState<ProviderId | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [dataForSeoLogin, setDataForSeoLogin] = useState("");
  const [dataForSeoPassword, setDataForSeoPassword] = useState("");
  const [shopDomain, setShopDomain] = useState("");
  const [shopifyToken, setShopifyToken] = useState("");
  const [crawlerDomain, setCrawlerDomain] = useState("");
  const [crawlerSignature, setCrawlerSignature] = useState("");
  const [crawlerSignatureInput, setCrawlerSignatureInput] = useState("");
  const [crawlerSignatureAgent, setCrawlerSignatureAgent] = useState('"https://shopify.com"');
  const [crawlerExpiresAt, setCrawlerExpiresAt] = useState("");
  const loadedProject = useRef<string | null>(null);

  useEffect(() => {
    let active = true;
    setError(null);
    // Evidence watcher refreshes must not unmount an in-flight Clarity query.
    if (loadedProject.current !== projectId) {
      loadedProject.current = projectId;
      setIntegration(null);
      setShopify(null);
      setBing(null);
      setClarity(null);
      setFeishu(null);
      setGitBackup(null);
      setShopDomain("");
      setShopifyToken("");
      setCrawlerDomain("");
      setCrawlerSignature("");
      setCrawlerSignatureInput("");
      setCrawlerSignatureAgent('"https://shopify.com"');
      setCrawlerExpiresAt("");
    }
    Promise.all([fetchGoogleIntegration(projectId), fetchShopifyIntegration(projectId), fetchBingIntegration(projectId)])
      .then(([googleResult, shopifyResult, bingResult]) => {
        if (!active) return;
        setIntegration(googleResult);
        setShopify(shopifyResult);
        setBing(bingResult);
        setShopDomain(shopifyResult.shop_domain || "");
        setCrawlerDomain(shopifyResult.crawler_access.domain_host || "");
        setCrawlerExpiresAt(dateTimeLocal(shopifyResult.crawler_access.expires_at));
      })
      .catch((reason) => { if (active) setError(messageFrom(reason)); });
    return () => { active = false; };
  }, [projectId, refreshKey, section]);

  useEffect(() => {
    let active = true;
    setClarity(null);
    fetchClarityIntegration(projectId)
      .then((result) => { if (active) setClarity(result); })
      .catch(() => {});
    return () => { active = false; };
  }, [projectId, refreshKey]);

  useEffect(() => {
    if (section !== "optional") return;
    let active = true;
    setDataForSeo(null);
    setFeishu(null);
    setGitBackup(null);
    Promise.all([
      fetchDataForSeoIntegration(projectId),
      fetchFeishuIntegration(projectId),
      fetchGitBackupIntegration(projectId, true),
    ])
      .then(([dfsResult, feishuResult, backupResult]) => {
        if (!active) return;
        setDataForSeo(dfsResult);
        setFeishu(feishuResult);
        setGitBackup(backupResult);
      })
      .catch((reason) => { if (active) setError(messageFrom(reason)); });
    return () => { active = false; };
  }, [projectId, refreshKey, section]);

  async function mutate(label: string, task: () => Promise<GoogleIntegration>, success: string): Promise<boolean> {
    setBusy(label);
    setError(null);
    setNotice(null);
    try {
      setIntegration(await task());
      setNotice(success);
      return true;
    } catch (reason) {
      setError(messageFrom(reason));
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function submitDataForSeo(event: FormEvent) {
    event.preventDefault();
    if (!dataForSeoLogin.trim() || !dataForSeoPassword) return;
    setBusy("dataforseo-save");
    setError(null);
    setNotice(null);
    try {
      setDataForSeo(await saveDataForSeoCredentials(projectId, dataForSeoLogin, dataForSeoPassword));
      setDataForSeoLogin("");
      setDataForSeoPassword("");
      setNotice("DataForSEO credentials verified and stored. The values will not be shown again.");
    } catch (reason) {
      setError(messageFrom(reason));
    } finally {
      setBusy(null);
    }
  }

  async function submitShopify(event: FormEvent) {
    event.preventDefault();
    if (!shopDomain.trim() || !shopifyToken.trim()) return;
    setBusy("shopify-save");
    setError(null);
    setNotice(null);
    try {
      const result = await saveShopifyCredentials(projectId, shopDomain, shopifyToken);
      setShopify(result);
      setShopDomain(result.shop_domain || shopDomain);
      setShopifyToken("");
      setNotice("Shopify Admin API connected. The access token will not be shown again.");
    } catch (reason) {
      setError(messageFrom(reason));
    } finally {
      setBusy(null);
    }
  }

  async function submitShopifyCrawlerAccess(event: FormEvent) {
    event.preventDefault();
    if (!crawlerDomain.trim() || !crawlerSignature.trim() || !crawlerSignatureInput.trim() || !crawlerExpiresAt) return;
    setBusy("shopify-crawler-save");
    setError(null);
    setNotice(null);
    try {
      const result = await saveShopifyCrawlerAccess(
        projectId,
        crawlerDomain,
        crawlerSignature,
        crawlerSignatureInput,
        crawlerSignatureAgent,
        new Date(crawlerExpiresAt).toISOString(),
      );
      setShopify(result);
      setCrawlerDomain(result.crawler_access.domain_host || crawlerDomain);
      setCrawlerSignature("");
      setCrawlerSignatureInput("");
      setCrawlerExpiresAt(dateTimeLocal(result.crawler_access.expires_at));
      setNotice("Shopify Crawler Access saved. The signature will not be shown again.");
    } catch (reason) {
      setError(messageFrom(reason));
    } finally {
      setBusy(null);
    }
  }

  async function mutateShopify(label: string, task: () => Promise<ShopifyIntegration>, success: string) {
    setBusy(label);
    setError(null);
    setNotice(null);
    try {
      const result = await task();
      setShopify(result);
      setShopDomain(result.shop_domain || "");
      setCrawlerDomain(result.crawler_access.domain_host || "");
      setCrawlerExpiresAt(dateTimeLocal(result.crawler_access.expires_at));
      setNotice(success);
    } catch (reason) {
      setError(messageFrom(reason));
    } finally {
      setBusy(null);
    }
  }

  async function mutateBing(label: string, task: () => Promise<BingIntegration>, success: string): Promise<boolean> {
    setBusy(label);
    setError(null);
    setNotice(null);
    try {
      setBing(await task());
      setNotice(success);
      return true;
    } catch (reason) {
      setError(messageFrom(reason));
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function mutateFeishu(label: string, task: () => Promise<FeishuIntegration>, success: string): Promise<boolean> {
    setBusy(label);
    setError(null);
    setNotice(null);
    try {
      setFeishu(await task());
      setNotice(success);
      return true;
    } catch (reason) {
      setError(messageFrom(reason));
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function runEvidence(action: "crux" | "gsc" | "ga4" | "bing") {
    setBusy(`${action}-verify`);
    setError(null);
    setNotice(null);
    try {
      await onRunAction(action);
      const label = action === "crux" ? "CrUX" : action === "ga4" ? "GA4" : action === "bing" ? "Bing Webmaster" : "GSC";
      setNotice(`${label} evidence collection queued.`);
    } catch (reason) {
      setError(messageFrom(reason));
      setNotice(null);
    } finally {
      setBusy(null);
    }
  }

  if ((!integration || !shopify) && !error) return <div className={styles.state}>Loading local integration status</div>;

  const crux = integration?.crux;
  const gsc = integration?.gsc;
  const ga4 = integration?.ga4;
  const visibleShopifyScopes = shopify?.scopes.slice(0, 8) || [];

  function profileMeta(profiles: number, binding?: string | null): string {
    if (binding) return `Bound · ${binding}`;
    if (profiles) return `${profiles} profile${profiles === 1 ? "" : "s"} · Not bound`;
    return "No auth profile";
  }

  const coreProviders: ProviderEntry[] = [
    {
      id: "shopify",
      label: "Shopify",
      subtitle: "Admin API",
      meta: shopify?.applicable
        ? (shopify.configured ? (shopify.shop_name || shopify.shop_domain || "Store connected") : "No store connected")
        : "Project is not a Shopify store",
      status: shopify?.status,
      logo: shopifyLogo,
    },
    {
      id: "shopify-crawler",
      label: "Crawler signature",
      subtitle: "Signed storefront crawl",
      meta: shopify?.applicable
        ? (shopify.crawler_access.configured ? `Signed · ${shopify.crawler_access.domain_host}` : "No signature saved")
        : "Project is not a Shopify store",
      status: shopify?.crawler_access.status,
      logo: shopifyLogo,
    },
  ];
  coreProviders.push(
    {
      id: "crux",
      label: "CrUX",
      subtitle: "Field performance",
      meta: crux?.configured ? (crux.source === "environment" ? "Environment key" : "Private runtime key") : "No API key",
      status: crux?.status,
      logo: chromeLogo,
    },
    {
      id: "gsc",
      label: "Search Console",
      subtitle: "Search Analytics",
      meta: profileMeta(gsc?.profiles.length || 0, gsc?.binding?.property),
      status: gsc?.status,
      logo: gscLogo,
    },
    {
      id: "bing",
      label: "Bing Webmaster Tools",
      subtitle: "Webmaster API",
      meta: bing?.site_url ? `Bound · ${bing.site_url}` : bing?.configured ? `${bing.sites_count} sites · Not bound` : "No API key",
      status: bing?.status,
      logo: bingLogo,
    },
    {
      id: "ga4",
      label: "GA4",
      subtitle: "Channel analytics",
      meta: profileMeta(integration?.ga4?.profiles.length || 0, integration?.ga4?.binding ? (integration.ga4.binding.display_name || integration.ga4.binding.property) : null),
      status: integration?.ga4?.status,
      logo: ga4Logo,
    },
    {
      id: "clarity",
      label: "Clarity",
      subtitle: "Behavior analytics",
      meta: clarity?.project_id ? `Project · ${clarity.project_id}` : clarity?.configured ? "Credentials stored" : "No project id",
      status: clarity?.status,
      logo: clarityLogo,
    },
  );
  const optionalProviders: ProviderEntry[] = [
    {
      id: "dataforseo",
      label: "DataForSEO",
      subtitle: "Keyword data",
      meta: dataForSeo?.configured ? "REST v3 · credentials stored" : "REST v3 · not configured",
      status: dataForSeo?.status,
      logo: dataForSeoLogo,
    },
    {
      id: "feishu",
      label: "Feishu / Lark",
      subtitle: "Bot & chat notifications",
      meta: feishu?.chat_id ? `Bound · ${feishu.chat_name || feishu.chat_id}` : feishu?.app_id ? `${feishu.app_id} · Not bound` : "No app credentials",
      status: feishu?.status,
      logo: feishuLogo,
    },
    {
      id: "git-backup",
      label: "Git Backup",
      subtitle: "Per-project cloud repository",
      meta: gitBackup
        ? !gitBackup.applicable
          ? "Default scaffold (not applicable)"
          : gitBackup.configured
            ? `${gitBackup.branch} · ${gitBackup.scope.profile} · ${gitBackup.changes.clean ? "Synced" : `${gitBackup.changes.total} pending`}`
            : gitBackup.initialized
              ? `${gitBackup.branch} · Local only`
              : "No remote repo"
        : "Separate backup repo",
      status: gitBackup?.status,
      logo: gitLogo,
    },
  ];
  const providers = section === "core" ? coreProviders : optionalProviders;
  const activeProvider = providers.find((provider) => provider.id === selectedProvider) ?? null;

  const banners = (
    <>
      {error ? <div className={styles.error} role="alert"><CircleAlert aria-hidden="true" size={17} /><span>{error}</span></div> : null}
      {notice ? <div className={styles.notice} role="status"><Check aria-hidden="true" size={17} /><span>{notice}</span></div> : null}
    </>
  );

  return (
    <section className={styles.page} aria-label="SEO integrations">
      <h1 className="srOnly">SEO integrations</h1>

      {!activeProvider ? banners : null}

      <div className={styles.board}>
        {providers.map((provider, index) => (
          <SourceCard
            key={provider.id}
            provider={provider}
            index={index}
            onOpen={() => {
              setError(null);
              setNotice(null);
              setSelectedProvider(provider.id);
            }}
          />
        ))}
        {section === "optional"
          ? optionalExternalLinks.map((link, index) => (
              <a
                key={link.href}
                className={cn(styles.card, styles.cardLink)}
                href={link.href}
                target="_blank"
                rel="noreferrer"
                aria-label={link.ariaLabel}
                style={{ animationDelay: `${(providers.length + index) * 40}ms` }}
              >
                <span className={styles.cardTop}>
                  <span className={styles.cardIcon}><BrandMark src={link.logo} size={20} /></span>
                  <ExternalLink className={styles.cardExternal} aria-hidden="true" size={15} />
                </span>
                <span className={styles.cardText}>
                  <strong className={styles.cardTitle}>{link.label}</strong>
                  <span className={styles.cardSubtitle}>{link.subtitle}</span>
                  <span className={styles.cardMeta}>{link.meta}</span>
                </span>
                <span className={styles.cardFoot}>
                  <span className={styles.cardAction}><span>Open</span><ArrowUpRight aria-hidden="true" size={14} /></span>
                </span>
              </a>
            ))
          : null}
      </div>

      <Drawer
        open={Boolean(activeProvider)}
        size="xl"
        surface="canvas"
        label={`Configure ${activeProvider?.label ?? "source"}`}
        closeLabel="Close configuration"
        eyebrow={`${section === "core" ? "Core sources" : "Optional providers"} · ${activeProvider?.label ?? ""}`}
        bodyClassName={styles.sheetBody}
        onClose={() => {
          setSelectedProvider(null);
          setError(null);
          setNotice(null);
        }}
      >
        {activeProvider ? banners : null}

      {section === "core" ? <>
      {activeProvider?.id === "bing" && bing ? (
        <BingPanel
          projectId={projectId}
          bing={bing}
          busy={busy}
          onSaveKey={(apiKey) =>
            mutateBing("bing-save", () => saveBingCredentials(projectId, apiKey), "Bing Webmaster API key verified and stored. The value will not be shown again.")
          }
          onVerifyConnection={async () => {
            await mutateBing("bing-verify", () => verifyBingConnection(projectId), "Bing Webmaster connection verified.");
          }}
          onRefreshSites={async () => {
            const res = await fetchBingSites(projectId);
            setBing(res.integration);
            return res;
          }}
          onBindSite={async (siteUrl) => {
            await mutateBing("bing-bind", () => saveBingBinding(projectId, siteUrl), "Bing Webmaster site bound to this project.");
          }}
          onDeleteKey={async () => {
            await mutateBing("bing-delete", () => deleteBingCredentials(projectId), "Bing API key removed.");
          }}
          onRunEvidence={() => runEvidence("bing")}
          onBusyChange={setBusy}
          onError={setError}
          onNotice={setNotice}
        />
      ) : null}

      {!shopify?.applicable && activeProvider?.id === "shopify" ? <article className={styles.integration}>
        <header className={styles.integrationHeader}>
          <BrandMark src={shopifyLogo} size={22} />
          <div><span>COMMERCE SOURCE</span><h2>Shopify Admin API</h2><p>Project-scoped store access for product, collection, content, and theme evidence.</p></div>
          <Status value="not_applicable" />
        </header>
        <div className={styles.unavailable}>
          <p><strong>Not available for this project.</strong> This project is not registered as a Shopify store, so Admin API credentials cannot be bound to it.</p>
          <p>Create a Shopify or Shopify headless project to connect a store; this card will then accept an Admin API token.</p>
        </div>
      </article> : null}

      {!shopify?.applicable && activeProvider?.id === "shopify-crawler" ? <article className={styles.integration}>
        <header className={styles.integrationHeader}>
          <BrandMark src={shopifyLogo} size={22} />
          <div><span>SHOPIFY CRAWLER ACCESS</span><h2>Signed storefront crawl</h2><p>Use the Web Bot Auth signature generated by Shopify. It is attached automatically to requests for this project domain.</p></div>
          <Status value="not_applicable" />
        </header>
        <div className={styles.unavailable}>
          <p><strong>Not available for this project.</strong> Crawler signatures are only available for Shopify projects, so no signature can be bound to this project domain.</p>
        </div>
      </article> : null}

      {shopify?.applicable ? <article hidden={activeProvider?.id !== "shopify"} className={styles.integration}>
        <header className={styles.integrationHeader}>
          <BrandMark src={shopifyLogo} size={22} />
          <div><span>COMMERCE SOURCE</span><h2>Shopify Admin API</h2><p>Project-scoped store access for future product, collection, content, and theme evidence.</p></div>
          <Status value={shopify.status} />
        </header>
        <div className={styles.ledger}>
          <div><span>Credential scope</span><strong>This SEO project</strong></div>
          <div><span>API version</span><strong>{shopify.api_version}</strong></div>
          <div><span>Secret visibility</span><strong>Write only</strong></div>
        </div>
        {shopify.configured ? <section className={styles.shopifyDetails} aria-label="Shopify connection details">
          <div><span>Connected store</span><strong>{shopify.shop_name || shopify.shop_domain}</strong><small>{shopify.shop_domain}</small></div>
          <div><span>Granted scopes</span><strong>{shopify.scopes.length}</strong><small>{visibleShopifyScopes.join(", ") || "No resource scopes reported"}{shopify.scopes.length > visibleShopifyScopes.length ? `, +${shopify.scopes.length - visibleShopifyScopes.length} more` : ""}</small></div>
          <div data-warning={shopify.write_scope_count > 0 ? "true" : undefined}><span>Permission posture</span><strong>{shopify.write_scope_count ? `${shopify.write_scope_count} write scopes granted` : "Read scopes only"}</strong><small>Last verified {formatDate(shopify.verified_at)}</small></div>
        </section> : null}
        <form className={`${styles.configuration} ${styles.shopifyConfiguration}`} onSubmit={submitShopify}>
          <div className={styles.shopifyFields}>
            <label className={styles.field}>
              <span>Shopify shop domain</span>
              <input
                aria-label="Shopify shop domain"
                value={shopDomain}
                onChange={(event) => setShopDomain(event.target.value)}
                placeholder="store.myshopify.com"
                autoCapitalize="none"
                autoComplete="off"
                spellCheck={false}
                disabled={Boolean(busy)}
                required
              />
              <small>Use the permanent .myshopify.com domain, not the public storefront domain.</small>
            </label>
            <label className={styles.field}>
              <span>{shopify.configured ? "Replace Admin API access token" : "Admin API access token"}</span>
              <input
                aria-label="Admin API access token"
                type="password"
                value={shopifyToken}
                onChange={(event) => setShopifyToken(event.target.value)}
                placeholder={shopify.configured ? "Enter a new token to rotate" : "Enter the custom app access token"}
                autoComplete="off"
                spellCheck={false}
                disabled={Boolean(busy)}
                required
              />
              <small>The Workbench verifies the store and granted scopes before saving.</small>
            </label>
          </div>
          <div className={styles.actions}>
            <button className={styles.primary} type="submit" disabled={!shopDomain.trim() || !shopifyToken.trim() || Boolean(busy)}>
              <KeyRound aria-hidden="true" size={16} />{busy === "shopify-save" ? "Verifying" : shopify.configured ? "Replace connection" : "Connect Shopify"}
            </button>
            <button type="button" disabled={!shopify.configured || Boolean(busy)} onClick={() => void mutateShopify("shopify-verify", () => verifyShopifyCredentials(projectId), "Shopify connection verified.")}>
              <RefreshCw aria-hidden="true" size={15} />{busy === "shopify-verify" ? "Verifying" : "Verify connection"}
            </button>
            {shopify.removable ? <button className={styles.danger} type="button" disabled={Boolean(busy)} onClick={() => {
              if (confirmAction("Remove this project's Shopify Admin API credentials? Existing evidence files will remain.")) {
                void mutateShopify("shopify-delete", () => deleteShopifyCredentials(projectId), "Shopify connection removed.");
              }
            }}><Trash2 aria-hidden="true" size={15} />Remove connection</button> : null}
          </div>
        </form>
      </article> : null}

      {shopify?.applicable ? <article hidden={activeProvider?.id !== "shopify-crawler"} className={styles.integration}>
        <header className={styles.integrationHeader}>
          <BrandMark src={shopifyLogo} size={22} />
          <div><span>SHOPIFY CRAWLER ACCESS</span><h2>Signed storefront crawl</h2><p>Use the Web Bot Auth signature generated by Shopify. It is attached automatically to requests for this project domain.</p></div>
          <Status value={shopify.crawler_access.status} />
        </header>
        <div className={styles.ledger}>
          <div><span>Signature scope</span><strong>{shopify.crawler_access.domain_host || "Project public domain"}</strong></div>
          <div><span>Expires</span><strong>{formatDate(shopify.crawler_access.expires_at)}</strong></div>
          <div><span>Secret visibility</span><strong>Write only</strong></div>
        </div>
        <form className={`${styles.configuration} ${styles.shopifyConfiguration}`} onSubmit={submitShopifyCrawlerAccess}>
          <div className={styles.shopifyFields}>
            <label className={styles.field}>
              <span>Public domain host</span>
              <input aria-label="Crawler access domain" value={crawlerDomain} onChange={(event) => setCrawlerDomain(event.target.value)} placeholder="www.example.com" autoCapitalize="none" autoComplete="off" spellCheck={false} disabled={Boolean(busy)} required />
              <small>Must match the host in this project's public URL.</small>
            </label>
            <label className={styles.field}>
              <span>Expiration date</span>
              <input aria-label="Crawler access expiration" type="datetime-local" value={crawlerExpiresAt} onChange={(event) => setCrawlerExpiresAt(event.target.value)} disabled={Boolean(busy)} required />
              <small>Shopify signatures expire automatically; save a new signature before this time.</small>
            </label>
          </div>
          <div className={styles.shopifyCrawlerFields}>
            <label className={styles.field}><span>Signature</span><textarea aria-label="Crawler Signature" value={crawlerSignature} onChange={(event) => setCrawlerSignature(event.target.value)} placeholder="Paste the Shopify Signature header" autoComplete="off" spellCheck={false} disabled={Boolean(busy)} required /></label>
            <label className={styles.field}><span>Signature-Input</span><textarea aria-label="Crawler Signature-Input" value={crawlerSignatureInput} onChange={(event) => setCrawlerSignatureInput(event.target.value)} placeholder="Paste the Shopify Signature-Input header" autoComplete="off" spellCheck={false} disabled={Boolean(busy)} required /></label>
            <label className={styles.field}><span>Signature-Agent</span><input aria-label="Crawler Signature-Agent" value={crawlerSignatureAgent} onChange={(event) => setCrawlerSignatureAgent(event.target.value)} disabled={Boolean(busy)} required /><small>Shopify's recommended value is &quot;https://shopify.com&quot;.</small></label>
          </div>
          <div className={styles.actions}>
            <button className={styles.primary} type="submit" disabled={!crawlerDomain.trim() || !crawlerSignature.trim() || !crawlerSignatureInput.trim() || !crawlerExpiresAt || Boolean(busy)}><KeyRound aria-hidden="true" size={16} />{busy === "shopify-crawler-save" ? "Storing" : shopify.crawler_access.configured ? "Replace crawler signature" : "Save crawler signature"}</button>
            {shopify.crawler_access.removable ? <button className={styles.danger} type="button" disabled={Boolean(busy)} onClick={() => {
              if (confirmAction("Remove this project's Shopify crawler signature?")) {
                void mutateShopify("shopify-crawler-delete", () => deleteShopifyCrawlerAccess(projectId), "Shopify crawler signature removed.");
              }
            }}><Trash2 aria-hidden="true" size={15} />Remove crawler signature</button> : null}
          </div>
        </form>
      </article> : null}

      {activeProvider?.id === "crux" && crux ? (
        <CruxPanel
          projectId={projectId}
          crux={crux}
          busy={busy}
          onSaveKey={(apiKey) =>
            mutate("crux-save", () => saveCruxKey(projectId, apiKey), "CrUX key stored. The value will not be shown again.")
          }
          onDeleteKey={async () => {
            await mutate("crux-delete", () => deleteCruxKey(projectId), "CrUX key removed.");
          }}
          onVerifyKey={verifyCruxKey}
          onRunEvidence={() => runEvidence("crux")}
          onBusyChange={setBusy}
          onError={setError}
          onNotice={setNotice}
        />
      ) : null}

      {activeProvider?.id === "gsc" && gsc ? (
        <GscPanel
          projectId={projectId}
          projectUrl={projectUrl}
          gsc={gsc}
          ga4Profiles={ga4?.profiles || []}
          busy={busy}
          onImport={async (profile, kind, payload) => {
            if (kind === "oauth") {
              setBusy("gsc-import");
              setError(null);
              setNotice("Waiting for Google consent in your browser.");
              try {
                setIntegration(await importGscCredentials(projectId, profile, kind, payload));
                setNotice("Google OAuth profile connected.");
                return true;
              } catch (reason) {
                setError(messageFrom(reason));
                setNotice(null);
                return false;
              } finally {
                setBusy(null);
              }
            }
            return mutate("gsc-import", () => importGscCredentials(projectId, profile, kind, payload), "Service account profile imported.");
          }}
          onReuse={async (sourceProfile) => {
            const candidate = ga4?.profiles.find((item) => item.profile === sourceProfile);
            setBusy("gsc-reuse");
            setError(null);
            setNotice(candidate?.credential_type === "oauth" ? "Waiting for Google consent in your browser." : null);
            try {
              setIntegration(await reuseGoogleCredential(projectId, "gsc", sourceProfile));
              setNotice(`Search Console authorized using ${sourceProfile}.`);
            } catch (reason) {
              setError(messageFrom(reason));
              setNotice(null);
            } finally {
              setBusy(null);
            }
          }}
          onLoadProperties={(profile) => fetchGscProperties(projectId, profile)}
          onBind={async (profile, property) => {
            await mutate("gsc-bind", () => saveGscBinding(projectId, profile, property), "Search Console property bound to this project.");
          }}
          onUnbind={async () => {
            await mutate("gsc-unbind", () => deleteGscBinding(projectId), "Search Console property disconnected.");
          }}
          onDeleteProfile={async (profile) => {
            await mutate("gsc-profile-delete", () => deleteGscProfile(projectId, profile), `Profile ${profile} deleted.`);
          }}
          onRunEvidence={() => runEvidence("gsc")}
          onBusyChange={setBusy}
          onError={setError}
          onNotice={setNotice}
        />
      ) : null}

      {activeProvider?.id === "ga4" && ga4 ? (
        <Ga4Panel
          projectId={projectId}
          projectUrl={projectUrl}
          projectName={projectName}
          ga4={ga4}
          gscProfiles={gsc?.profiles || []}
          busy={busy}
          onImport={async (profile, kind, payload) => {
            if (kind === "oauth") {
              setBusy("ga4-import");
              setError(null);
              setNotice("Waiting for Google consent in your browser.");
              try {
                setIntegration(await importGa4Credentials(projectId, profile, payload, kind));
                setNotice("GA4 Desktop OAuth profile connected.");
                return true;
              } catch (reason) {
                setError(messageFrom(reason));
                setNotice(null);
                return false;
              } finally {
                setBusy(null);
              }
            }
            return mutate(
              "ga4-import",
              () => importGa4Credentials(projectId, profile, payload, kind),
              kind === "service_account" ? "GA4 service account profile imported." : "GA4 analytics.readonly profile connected.",
            );
          }}
          onReuse={async (sourceProfile) => {
            const candidate = gsc?.profiles.find((item) => item.profile === sourceProfile);
            setBusy("ga4-reuse");
            setError(null);
            setNotice(candidate?.credential_type === "oauth" ? "Waiting for Google consent in your browser." : null);
            try {
              setIntegration(await reuseGoogleCredential(projectId, "ga4", sourceProfile));
              setNotice(`GA4 authorized using ${sourceProfile}.`);
            } catch (reason) {
              setError(messageFrom(reason));
              setNotice(null);
            } finally {
              setBusy(null);
            }
          }}
          onLoadProperties={(profile) => fetchGa4Properties(projectId, profile)}
          onBind={async (profile, property) => {
            await mutate("ga4-bind", () => saveGa4Binding(projectId, profile, property), "GA4 property bound to this project.");
          }}
          onUnbind={async () => {
            await mutate("ga4-unbind", () => deleteGa4Binding(projectId), "GA4 property disconnected.");
          }}
          onDeleteProfile={async (profile) => {
            await mutate("ga4-profile-delete", () => deleteGa4Profile(projectId, profile), `Profile ${profile} deleted.`);
          }}
          onRunEvidence={() => runEvidence("ga4")}
          onBusyChange={setBusy}
          onError={setError}
          onNotice={setNotice}
        />
      ) : null}

      {activeProvider?.id === "clarity" ? <ClarityPanel key={projectId} projectId={projectId} onUpdated={setClarity} /> : null}
      </> : (
        <>
          {dataForSeo ? <article hidden={activeProvider?.id !== "dataforseo"} className={styles.integration}>
        <header className={styles.integrationHeader}>
          <BrandMark src={dataForSeoLogo} size={22} />
          <div><span>OPTIONAL KEYWORD DATA</span><h2>DataForSEO</h2><p>Project-scoped credentials for paid keyword evidence. Saving verifies the account with a free request; keyword calls stay disabled until a workflow explicitly requests them.</p></div>
          {dataForSeo ? <Status value={dataForSeo.status} /> : null}
        </header>
        <div className={styles.ledger}>
          <div><span>Transport</span><strong>REST API v3</strong></div>
          <div><span>Billing</span><strong>Metered per request</strong></div>
          <div><span>Secret visibility</span><strong>Write only</strong></div>
        </div>
        <form className={styles.configuration} onSubmit={submitDataForSeo}>
          <div className={styles.twoFields}>
            <label className={styles.field}>
              <span>{dataForSeo?.configured ? "Replace API login" : "API login"}</span>
              <input aria-label="DataForSEO API login" type="text" value={dataForSeoLogin} onChange={(event) => setDataForSeoLogin(event.target.value)} placeholder="API Access login" autoCapitalize="none" autoComplete="username" spellCheck={false} disabled={Boolean(busy)} required />
              <small>Use the login shown in DataForSEO API Access.</small>
            </label>
            <label className={styles.field}>
              <span>{dataForSeo?.configured ? "Replace API password" : "API password"}</span>
              <input aria-label="DataForSEO API password" type="password" value={dataForSeoPassword} onChange={(event) => setDataForSeoPassword(event.target.value)} placeholder="API password, not account password" autoComplete="new-password" spellCheck={false} disabled={Boolean(busy)} required />
              <small>This is different from the password used to sign in to the website.</small>
            </label>
          </div>
          <div className={styles.actions}>
            <button className={styles.primary} type="submit" disabled={!dataForSeoLogin.trim() || !dataForSeoPassword || Boolean(busy)}><KeyRound aria-hidden="true" size={16} />{busy === "dataforseo-save" ? "Verifying" : dataForSeo?.configured ? "Verify and replace" : "Verify and store"}</button>
            {dataForSeo?.removable ? <button className={styles.danger} type="button" disabled={Boolean(busy)} onClick={() => {
              if (confirmAction("Remove this project's DataForSEO credentials? Existing evidence files will remain.")) {
                setBusy("dataforseo-delete");
                setError(null);
                setNotice(null);
                void deleteDataForSeoCredentials(projectId)
                  .then((result) => { setDataForSeo(result); setNotice("DataForSEO credentials removed."); })
                  .catch((reason) => setError(messageFrom(reason)))
                  .finally(() => setBusy(null));
              }
            }}><Trash2 aria-hidden="true" size={15} />Remove credentials</button> : null}
          </div>
        </form>
          </article> : activeProvider?.id === "dataforseo" ? <div className={styles.state}>Loading optional provider status</div> : null}
          {activeProvider?.id === "feishu" && feishu ? (
            <FeishuPanel
              projectId={projectId}
              feishu={feishu}
              busy={busy}
              onSaveCredentials={(appId, appSecret, domain) =>
                mutateFeishu("feishu-save", () => saveFeishuCredentials(projectId, appId, appSecret, domain), "Feishu app credentials verified and stored.")
              }
              onVerifyConnection={async () => {
                await mutateFeishu("feishu-verify", () => verifyFeishuConnection(projectId), "Feishu app connection verified.");
              }}
              onLoadChats={async () => {
                const res = await fetchFeishuChats(projectId);
                setFeishu(res.integration);
                return res;
              }}
              onBindChat={async (chatId, chatName) => {
                await mutateFeishu("feishu-bind", () => saveFeishuBinding(projectId, chatId, chatName), "Feishu session bound to this project.");
              }}
              onUnbindChat={async () => {
                await mutateFeishu("feishu-unbind", () => deleteFeishuBinding(projectId), "Feishu session disconnected.");
              }}
              onSendTest={() => sendFeishuTestMessage(projectId)}
              onDeleteCredentials={async () => {
                await mutateFeishu("feishu-delete", () => deleteFeishuCredentials(projectId), "Feishu credentials removed.");
              }}
              onBusyChange={setBusy}
              onError={setError}
              onNotice={setNotice}
            />
          ) : activeProvider?.id === "feishu" ? <div className={styles.state}>Loading Feishu status</div> : null}
          {activeProvider?.id === "git-backup" && gitBackup ? (
            <GitBackupPanel
              projectId={projectId}
              backup={gitBackup}
              busy={busy}
              onConfigure={async (payload) => {
                setBusy("git-backup-config");
                setError(null);
                setNotice(null);
                try {
                  setGitBackup(await configureGitBackup(projectId, payload));
                  setNotice("Git backup configuration saved.");
                  return true;
                } catch (reason) {
                  setError(messageFrom(reason));
                  return false;
                } finally {
                  setBusy(null);
                }
              }}
              onUpdateScope={async (payload) => {
                setBusy("git-backup-scope");
                setError(null);
                setNotice(null);
                try {
                  const result = await updateGitBackupScope(projectId, payload);
                  setGitBackup(result.integration);
                  setNotice(
                    result.pruned_files.length > 0
                      ? `Backup scope saved and untracked ${result.pruned_files.length} ignored file(s).`
                      : "Backup scope saved.",
                  );
                  return true;
                } catch (reason) {
                  setError(messageFrom(reason));
                  return false;
                } finally {
                  setBusy(null);
                }
              }}
              onPreviewScope={(payload) => previewGitBackupScope(projectId, payload)}
              onVerify={async () => {
                setBusy("git-backup-verify");
                setError(null);
                setNotice(null);
                try {
                  const result = await verifyGitBackupRemote(projectId);
                  setGitBackup(result.integration);
                  setNotice(`Remote reachable (${result.remote_branches.length} branch${result.remote_branches.length === 1 ? "" : "es"}).`);
                } catch (reason) {
                  setError(messageFrom(reason));
                } finally {
                  setBusy(null);
                }
              }}
              onPush={async (message) => {
                setBusy("git-backup-push");
                setError(null);
                setNotice(null);
                try {
                  const result = await pushGitBackup(projectId, { message, push: true });
                  setGitBackup(result.integration);
                  setNotice(
                    result.committed
                      ? `Backed up and pushed commit ${result.commit || ""} (${result.changed_count} files).`
                      : "No new file changes to commit; remote is up to date.",
                  );
                } catch (reason) {
                  setError(messageFrom(reason));
                } finally {
                  setBusy(null);
                }
              }}
              onPull={async () => {
                setBusy("git-backup-pull");
                setError(null);
                setNotice(null);
                try {
                  const result = await pullGitBackup(projectId);
                  setGitBackup(result.integration);
                  setNotice("Pulled latest updates from remote backup repository.");
                } catch (reason) {
                  setError(messageFrom(reason));
                } finally {
                  setBusy(null);
                }
              }}
              onRefresh={async () => {
                setBusy("git-backup-refresh");
                setError(null);
                setNotice(null);
                try {
                  setGitBackup(await fetchGitBackupIntegration(projectId, true));
                  setNotice("Git backup status refreshed.");
                } catch (reason) {
                  setError(messageFrom(reason));
                } finally {
                  setBusy(null);
                }
              }}
              onDisconnect={async () => {
                setBusy("git-backup-disconnect");
                setError(null);
                setNotice(null);
                try {
                  setGitBackup(await disconnectGitBackupRemote(projectId));
                  setNotice("Remote backup repository disconnected. Local files and history remain intact.");
                } catch (reason) {
                  setError(messageFrom(reason));
                } finally {
                  setBusy(null);
                }
              }}
              onBusyChange={setBusy}
              onError={setError}
              onNotice={setNotice}
            />
          ) : activeProvider?.id === "git-backup" ? <div className={styles.state}>Loading Git backup status</div> : null}
        </>
      )}
      </Drawer>
    </section>
  );
}

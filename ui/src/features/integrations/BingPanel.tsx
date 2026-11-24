import { ExternalLink, KeyRound, Link2, RefreshCw, Trash2 } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";

import type { BingIntegration, BingSite } from "../../api/types";
import bingLogo from "../../assets/brands/bing.png";
import { confirmAction } from "../../components/ActionButton";
import { StatusPill, statusLabel, statusTone } from "../../components/StatusPill";
import styles from "./IntegrationsPage.module.css";

function Status({ value }: { value: string }) {
  return <StatusPill value={statusLabel(value)} tone={statusTone(value, "evidence")} />;
}

type BingPanelProps = {
  projectId: string;
  bing: BingIntegration;
  busy: string | null;
  onSaveKey: (apiKey: string) => Promise<boolean>;
  onVerifyConnection: () => Promise<void>;
  onRefreshSites: () => Promise<{ sites: BingSite[]; integration: BingIntegration }>;
  onBindSite: (siteUrl: string) => Promise<void>;
  onDeleteKey: () => Promise<void>;
  onRunEvidence: () => Promise<void>;
  onBusyChange: (value: string | null) => void;
  onError: (message: string | null) => void;
  onNotice: (message: string | null) => void;
};

export function BingPanel({
  projectId,
  bing,
  busy,
  onSaveKey,
  onVerifyConnection,
  onRefreshSites,
  onBindSite,
  onDeleteKey,
  onRunEvidence,
  onBusyChange,
  onError,
  onNotice,
}: BingPanelProps) {
  const [apiKey, setApiKey] = useState("");
  const verifiedSites = bing.sites.filter((site) => site.is_verified);
  const [selectedSite, setSelectedSite] = useState(bing.site_url || verifiedSites[0]?.site_url || "");

  useEffect(() => {
    setApiKey("");
  }, [projectId]);

  useEffect(() => {
    const available = bing.sites.filter((site) => site.is_verified);
    setSelectedSite((current) => {
      if (bing.site_url) return bing.site_url;
      if (available.some((site) => site.site_url === current)) return current;
      return available[0]?.site_url || "";
    });
  }, [projectId, bing.site_url, bing.sites]);

  async function submitKey(event: FormEvent) {
    event.preventDefault();
    if (!apiKey.trim()) return;
    const saved = await onSaveKey(apiKey);
    if (saved) setApiKey("");
  }

  async function refreshSites() {
    onBusyChange("bing-sites");
    onError(null);
    onNotice(null);
    try {
      const result = await onRefreshSites();
      const verified = result.sites.filter((site) => site.is_verified);
      setSelectedSite(result.integration.site_url || verified[0]?.site_url || "");
      onNotice(
        verified.length
          ? `Loaded ${verified.length} verified site${verified.length === 1 ? "" : "s"} from Bing.`
          : "No verified Bing sites found under this API key yet.",
      );
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : "Could not load Bing Webmaster sites.");
    } finally {
      onBusyChange(null);
    }
  }

  return (
    <article className={styles.integration}>
      <header className={styles.integrationHeader}>
        <img className={styles.brandMark} src={bingLogo} alt="" width={22} height={22} decoding="async" />
        <div>
          <span>SEARCH EVIDENCE</span>
          <h2>Bing Webmaster Tools</h2>
          <p>Read-only search query, landing page, traffic, and crawl statistics from Bing Webmaster Tools.</p>
        </div>
        <Status value={bing.status} />
      </header>

      <div className={styles.ledger}>
        <div>
          <span>API key</span>
          <strong>
            {bing.source === "environment"
              ? "Process environment"
              : bing.source === "private_file"
                ? "Private runtime file"
                : "Not configured"}
          </strong>
        </div>
        <div>
          <span>Bound site</span>
          <strong>{bing.site_url || "Not bound"}</strong>
        </div>
        <div>
          <span>Secret visibility</span>
          <strong>Write only</strong>
        </div>
      </div>

      <details className={styles.guide} open={!bing.configured}>
        <summary>Setup guide · 3 steps (Bing Webmaster API key)</summary>
        <ol className={styles.guideSteps}>
          <li>
            Sign in to{" "}
            <a href="https://www.bing.com/webmasters" target="_blank" rel="noreferrer">
              Bing Webmaster Tools <ExternalLink aria-hidden="true" size={12} />
            </a>{" "}
            and add your site (you can import directly from Google Search Console).
          </li>
          <li>
            Open <strong>Settings (gear icon) → API Access → API Key</strong> and generate or copy your key.
          </li>
          <li>Paste the API key below; Workbench automatically binds the matching verified site when present.</li>
        </ol>
      </details>

      <form className={styles.configuration} onSubmit={submitKey}>
        <label className={styles.field}>
          <span>{bing.configured ? "Replace Bing API key" : "Bing API key"}</span>
          <input
            aria-label="Bing API key"
            type="password"
            value={apiKey}
            onChange={(event) => setApiKey(event.target.value)}
            placeholder={bing.configured ? "Enter a new key to rotate" : "Paste Bing Webmaster API key"}
            autoComplete="new-password"
            spellCheck={false}
            disabled={bing.source === "environment" || Boolean(busy)}
          />
          <small>
            {bing.source === "environment"
              ? "Restart the UI with a different SEO_WORKBENCH_BING_API_KEY value to rotate this key."
              : "Write-only; stored with 0600 permissions inside this project runtime."}
          </small>
        </label>
        <div className={styles.actions}>
          <button
            className={styles.primary}
            type="submit"
            disabled={!apiKey.trim() || bing.source === "environment" || Boolean(busy)}
          >
            <KeyRound aria-hidden="true" size={16} />
            {busy === "bing-save" ? "Verifying" : bing.configured ? "Replace key" : "Verify and connect"}
          </button>
          <button
            type="button"
            disabled={!bing.configured || Boolean(busy)}
            onClick={() => void onVerifyConnection()}
          >
            <RefreshCw aria-hidden="true" size={15} />
            {busy === "bing-verify" ? "Verifying" : "Verify key"}
          </button>
          {bing.removable ? (
            <button
              className={styles.danger}
              type="button"
              disabled={Boolean(busy)}
              onClick={() => {
                if (confirmAction("Remove this project's Bing API key? Existing Bing evidence files will remain.")) {
                  void onDeleteKey();
                }
              }}
            >
              <Trash2 aria-hidden="true" size={15} />
              Remove key
            </button>
          ) : null}
        </div>
      </form>

      {bing.configured ? (
        <section className={styles.panel} aria-label="Bing site binding">
          <div className={styles.panelHeading}>
            <Link2 aria-hidden="true" size={16} />
            <div>
              <h3>Verified Bing site</h3>
              <p>Only verified sites in your Bing account can be bound for evidence collection.</p>
            </div>
          </div>

          {!bing.site_url && bing.unverified_match ? (
            <div className={styles.inlineNotice} data-tone="warning" role="status">
              <span>
                Found matching unverified site <code>{bing.unverified_match}</code> in Bing. Verify ownership in Bing Webmaster Tools, then click Refresh sites.
              </span>
            </div>
          ) : null}

          <div className={styles.propertyRow}>
            <label className={styles.field}>
              <span>Bing Webmaster site</span>
              <select
                aria-label="Bing Webmaster site"
                value={selectedSite}
                onChange={(event) => setSelectedSite(event.target.value)}
                disabled={Boolean(busy) || verifiedSites.length === 0}
              >
                {verifiedSites.length === 0 ? (
                  <option value="">No verified sites loaded yet</option>
                ) : (
                  verifiedSites.map((site) => (
                    <option key={site.site_url} value={site.site_url}>
                      {site.site_url}
                    </option>
                  ))
                )}
              </select>
            </label>
            <button type="button" disabled={Boolean(busy)} onClick={() => void refreshSites()}>
              <RefreshCw aria-hidden="true" size={14} />
              Refresh sites
            </button>
          </div>

          <div className={styles.actions}>
            <button
              className={styles.primary}
              type="button"
              disabled={!selectedSite || Boolean(busy)}
              onClick={() => void onBindSite(selectedSite)}
            >
              {busy === "bing-bind" ? "Binding" : bing.site_url ? "Update bound site" : "Bind site"}
            </button>
          </div>
        </section>
      ) : null}

      <div className={styles.collectRow}>
        <div>
          <RefreshCw aria-hidden="true" size={18} />
          <span>
            <strong>Collect read-only Bing evidence</strong>
            <small>
              Rank &amp; traffic, top search queries, landing pages, and Bingbot crawl stats.
              {bing.latest_evidence?.generated_at ? ` Last collected: ${bing.latest_evidence.status}` : ""}
            </small>
          </span>
        </div>
        <button
          className={styles.primary}
          type="button"
          disabled={bing.status !== "ready" || Boolean(busy)}
          onClick={() => void onRunEvidence()}
        >
          {busy === "bing-verify" ? "Queuing" : "Collect Bing evidence"}
        </button>
      </div>
    </article>
  );
}

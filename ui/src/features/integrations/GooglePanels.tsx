import {
  BarChart3,
  Check,
  Copy,
  ExternalLink,
  KeyRound,
  Link2,
  RefreshCw,
  SearchCheck,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { type DragEvent, type FormEvent, useEffect, useRef, useState } from "react";

import type {
  CruxVerifyResult,
  Ga4CredentialProfile,
  Ga4Property,
  GoogleCredentialProfile,
  GoogleIntegration,
  GscProperty,
} from "../../api/types";
import chromeLogo from "../../assets/brands/chrome.svg";
import ga4Logo from "../../assets/brands/ga4.svg";
import gscLogo from "../../assets/brands/gsc.png";
import { confirmAction } from "../../components/ActionButton";
import { HelpTooltip } from "../../components/HelpTooltip";
import { StatusPill, statusLabel, statusTone } from "../../components/StatusPill";
import { cn } from "../../lib/utils";
import {
  gscPropertyCoversUrl,
  inspectGoogleCredentialJson,
  pickBestGa4Property,
  pickBestGscProperty,
  uniqueProfileName,
  type InspectedGoogleCredential,
} from "./googleCredentials";
import styles from "./IntegrationsPage.module.css";

function formatDate(value?: string | null): string {
  if (!value) return "Not recorded";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

function Status({ value }: { value: string }) {
  return <StatusPill value={statusLabel(value)} tone={statusTone(value, "evidence")} />;
}

function ConnectionSteps({
  boundLabel,
  profileCount,
  status,
}: {
  boundLabel?: string | null;
  profileCount: number;
  status?: string;
}) {
  return (
    <ol className={styles.steps}>
      <li data-state={profileCount ? "ready" : "current"}>
        <span>1</span>
        <div>
          <strong>Auth profile</strong>
          <small>{profileCount ? `${profileCount} available` : "Add Google credential"}</small>
        </div>
      </li>
      <li data-state={boundLabel ? "ready" : profileCount ? "current" : "waiting"}>
        <span>2</span>
        <div>
          <strong>Project property</strong>
          <small>{boundLabel || "Not bound"}</small>
        </div>
      </li>
      <li data-state={status === "ready" ? "current" : "waiting"}>
        <span>3</span>
        <div>
          <strong>Evidence</strong>
          <small>{status === "ready" ? "Ready to collect" : "Complete setup first"}</small>
        </div>
      </li>
    </ol>
  );
}

function CopyEmailButton({ email }: { email: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(email);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <button
      type="button"
      className={styles.inlineCopy}
      aria-label={`Copy ${email}`}
      onClick={() => void copy()}
    >
      {copied ? <Check aria-hidden="true" size={12} /> : <Copy aria-hidden="true" size={12} />}
      <span>{copied ? "Copied" : "Copy"}</span>
    </button>
  );
}

type CruxPanelProps = {
  projectId: string;
  crux: GoogleIntegration["crux"];
  busy: string | null;
  onSaveKey: (apiKey: string) => Promise<boolean>;
  onDeleteKey: () => Promise<void>;
  onVerifyKey: (projectId: string) => Promise<CruxVerifyResult>;
  onRunEvidence: () => Promise<void>;
  onBusyChange: (value: string | null) => void;
  onError: (message: string | null) => void;
  onNotice: (message: string | null) => void;
};

export function CruxPanel({
  projectId,
  crux,
  busy,
  onSaveKey,
  onDeleteKey,
  onVerifyKey,
  onRunEvidence,
  onBusyChange,
  onError,
  onNotice,
}: CruxPanelProps) {
  const [cruxKey, setCruxKey] = useState("");
  const [verifyResult, setVerifyResult] = useState<CruxVerifyResult | null>(null);

  useEffect(() => {
    setVerifyResult(null);
  }, [projectId, crux.configured]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!cruxKey.trim()) return;
    setVerifyResult(null);
    const saved = await onSaveKey(cruxKey);
    if (saved) setCruxKey("");
  }

  async function verifyNow() {
    onBusyChange("crux-check");
    onError(null);
    onNotice(null);
    setVerifyResult(null);
    try {
      const result = await onVerifyKey(projectId);
      setVerifyResult(result);
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : "CrUX API key verification failed.");
    } finally {
      onBusyChange(null);
    }
  }

  return (
    <article className={styles.integration}>
      <header className={styles.integrationHeader}>
        <img className={styles.brandMark} src={chromeLogo} alt="" width={22} height={22} decoding="async" />
        <div>
          <span>FIELD PERFORMANCE</span>
          <h2>Chrome UX Report</h2>
          <p>One workspace-level Google Cloud API key for official CrUX field metrics across all local projects.</p>
        </div>
        <Status value={crux.status} />
      </header>

      <div className={styles.ledger}>
        <div><span>Credential scope</span><strong>All local projects</strong></div>
        <div><span>Managed by</span><strong>{crux.source === "environment" ? "Process environment" : crux.source === "private_file" ? "Private runtime file" : "Not configured"}</strong></div>
        <div><span>Secret visibility</span><strong>Write only</strong></div>
      </div>

      <details className={styles.guide} open={!crux.configured}>
        <summary>Setup guide · 3 steps (Google Cloud API key)</summary>
        <ol className={styles.guideSteps}>
          <li>
            Enable the{" "}
            <a href="https://console.cloud.google.com/apis/library/chromeuxreport.googleapis.com" target="_blank" rel="noreferrer">
              Chrome UX Report API <ExternalLink aria-hidden="true" size={12} />
            </a>{" "}
            in your Google Cloud project.
          </li>
          <li>
            Create an API key under{" "}
            <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noreferrer">
              APIs &amp; Services → Credentials <ExternalLink aria-hidden="true" size={12} />
            </a>{" "}
            (restricting it to Chrome UX Report API is recommended).
          </li>
          <li>Paste the key below and test it once; the value stays write-only in local runtime.</li>
        </ol>
      </details>

      <form className={styles.configuration} onSubmit={submit}>
        <label className={styles.field}>
          <span>{crux.configured ? "Replace API key" : "API key"}</span>
          <input
            aria-label="API key"
            type="password"
            value={cruxKey}
            onChange={(event) => setCruxKey(event.target.value)}
            placeholder={crux.configured ? "Enter a new key to rotate" : "AIza..."}
            autoComplete="off"
            spellCheck={false}
            disabled={crux.source === "environment" || Boolean(busy)}
          />
          <small>
            {crux.source === "environment"
              ? "Restart the UI with a different SEO_WORKBENCH_CRUX_API_KEY value to rotate this key."
              : "After saving, the key is never returned to this page."}
          </small>
        </label>
        <div className={styles.actions}>
          <button
            className={styles.primary}
            type="submit"
            disabled={!cruxKey.trim() || crux.source === "environment" || Boolean(busy)}
          >
            <KeyRound aria-hidden="true" size={16} />
            {busy === "crux-save" ? "Storing" : crux.configured ? "Rotate key" : "Store key"}
          </button>
          <button
            type="button"
            disabled={!crux.configured || Boolean(busy)}
            onClick={() => void verifyNow()}
          >
            <RefreshCw aria-hidden="true" size={15} />
            {busy === "crux-check" ? "Testing key" : "Test API key"}
          </button>
          <HelpTooltip label="CrUX key verification" align="right">
            <>
              <strong>Tests your key with one lightweight origin check.</strong>
              <ul>
                <li>Confirms the key is accepted and Chrome UX Report API is enabled.</li>
                <li>&ldquo;No field record&rdquo; still verifies the key; it only means the origin lacks Chrome traffic volume.</li>
              </ul>
            </>
          </HelpTooltip>
          {crux.removable ? (
            <button
              className={styles.danger}
              type="button"
              disabled={Boolean(busy)}
              onClick={() => {
                if (confirmAction("Remove the workspace CrUX API key? Existing evidence files will remain.")) {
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

      {verifyResult ? (
        <div className={styles.inlineNotice} data-tone={verifyResult.has_data ? "success" : "info"} role="status">
          <Check aria-hidden="true" size={15} />
          <span>{verifyResult.detail} ({verifyResult.origin})</span>
        </div>
      ) : null}

      <div className={styles.collectRow}>
        <div>
          <RefreshCw aria-hidden="true" size={18} />
          <span>
            <strong>Collect read-only CrUX evidence</strong>
            <small>28-day field Core Web Vitals and 40-week history for aggregate, mobile, and desktop.</small>
          </span>
        </div>
        <button
          className={styles.primary}
          type="button"
          disabled={!crux.configured || Boolean(busy)}
          onClick={() => void onRunEvidence()}
        >
          {busy === "crux-verify" ? "Queuing" : "Collect CrUX evidence"}
        </button>
      </div>
    </article>
  );
}

function GoogleSetupGuide({ service, hasProfiles }: { service: "gsc" | "ga4"; hasProfiles: boolean }) {
  const isGsc = service === "gsc";
  return (
    <details className={styles.guide} open={!hasProfiles}>
      <summary>Setup guide · Desktop OAuth (recommended) or Service account</summary>
      <div className={styles.guideGrid}>
        <div className={styles.guideCard}>
          <strong>Option A · Desktop OAuth (Recommended)</strong>
          <p>Sign in with your Google account once. Sees every property you already have access to.</p>
          <ol className={styles.guideSteps}>
            <li>
              Enable{" "}
              {isGsc ? (
                <a href="https://console.cloud.google.com/apis/library/searchconsole.googleapis.com" target="_blank" rel="noreferrer">
                  Search Console API <ExternalLink aria-hidden="true" size={12} />
                </a>
              ) : (
                <>
                  <a href="https://console.cloud.google.com/apis/library/analyticsadmin.googleapis.com" target="_blank" rel="noreferrer">
                    Analytics Admin API <ExternalLink aria-hidden="true" size={12} />
                  </a>
                  {" & "}
                  <a href="https://console.cloud.google.com/apis/library/analyticsdata.googleapis.com" target="_blank" rel="noreferrer">
                    Analytics Data API <ExternalLink aria-hidden="true" size={12} />
                  </a>
                </>
              )}
              .
            </li>
            <li>
              Create an <strong>OAuth client ID → Desktop app</strong> in{" "}
              <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noreferrer">
                Google Cloud Credentials <ExternalLink aria-hidden="true" size={12} />
              </a>{" "}
              and download JSON.
            </li>
            <li>Drop the JSON below — a browser sign-in opens once.</li>
          </ol>
        </div>
        <div className={styles.guideCard}>
          <strong>Option B · Service account (Automation &amp; teams)</strong>
          <p>Headless JSON key; requires adding its email address to each property.</p>
          <ol className={styles.guideSteps}>
            <li>
              Create a Service Account JSON key in{" "}
              <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noreferrer">
                Google Cloud Credentials <ExternalLink aria-hidden="true" size={12} />
              </a>
              .
            </li>
            <li>
              {isGsc ? (
                <>
                  Add the <code>client_email</code> as a user (Restricted or Full) in{" "}
                  <a href="https://search.google.com/search-console" target="_blank" rel="noreferrer">
                    Search Console <ExternalLink aria-hidden="true" size={12} />
                  </a>
                  .
                </>
              ) : (
                <>
                  Add the <code>client_email</code> as a <strong>Viewer</strong> in{" "}
                  <a href="https://analytics.google.com/" target="_blank" rel="noreferrer">
                    Google Analytics Admin <ExternalLink aria-hidden="true" size={12} />
                  </a>
                  .
                </>
              )}
            </li>
            <li>Drop the JSON below, then bind the property.</li>
          </ol>
        </div>
      </div>
    </details>
  );
}

function ReuseGoogleBanner({
  target,
  candidates,
  busy,
  onReuse,
}: {
  target: "gsc" | "ga4";
  candidates: Array<GoogleCredentialProfile | Ga4CredentialProfile>;
  busy: boolean;
  onReuse: (sourceProfile: string) => void;
}) {
  if (!candidates.length) return null;
  const sourceName = target === "ga4" ? "Search Console" : "Google Analytics 4";
  const targetScope = target === "ga4" ? "analytics.readonly" : "webmasters.readonly";

  return (
    <div className={styles.reuseBanner}>
      <div className={styles.reuseHead}>
        <Sparkles aria-hidden="true" size={15} />
        <div>
          <strong>Already connected in {sourceName}</strong>
          <small>Reuse your existing Google credential without re-uploading a JSON file.</small>
        </div>
        <HelpTooltip label="Credential reuse boundary" align="right">
          <>
            <strong>Keeps Search Console and GA4 tokens separate.</strong>
            <ul>
              <li>Grants only read-only <code>{targetScope}</code> scope for this service.</li>
              <li>Service accounts still need permission on the target {target === "ga4" ? "GA4 property" : "Search Console property"}.</li>
            </ul>
          </>
        </HelpTooltip>
      </div>
      <div className={styles.actions}>
        {candidates.map((candidate) => (
          <button
            key={candidate.profile}
            type="button"
            disabled={busy}
            onClick={() => onReuse(candidate.profile)}
          >
            <KeyRound aria-hidden="true" size={14} />
            {candidate.credential_type === "oauth"
              ? `Authorize with ${candidate.profile}`
              : `Use ${candidate.profile} (service account)`}
          </button>
        ))}
      </div>
    </div>
  );
}

function GoogleAuthUploader({
  service,
  existingProfiles,
  busy,
  busyLabel,
  onSubmitCredential,
}: {
  service: "gsc" | "ga4";
  existingProfiles: string[];
  busy: boolean;
  busyLabel: string | null;
  onSubmitCredential: (
    profile: string,
    kind: "oauth" | "service_account" | "oauth_token",
    payload: Record<string, unknown>,
  ) => Promise<boolean>;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [fileName, setFileName] = useState("");
  const [inspected, setInspected] = useState<ReturnType<typeof inspectGoogleCredentialJson> | null>(null);
  const [autoProfile, setAutoProfile] = useState("");
  const [customProfile, setCustomProfile] = useState<string | null>(null);

  async function processFile(file: File | null) {
    if (!file) {
      setFileName("");
      setInspected(null);
      setAutoProfile("");
      setCustomProfile(null);
      return;
    }
    setFileName(file.name);
    setCustomProfile(null);
    if (file.size > 128 * 1024) {
      setInspected({ ok: false, reason: "invalid", message: "Credential file exceeds the 128 KB limit." });
      setAutoProfile("");
      return;
    }
    const text = typeof file.text === "function" ? await file.text() : await new Response(file).text();
    const result = inspectGoogleCredentialJson(text, service);
    setInspected(result);
    if (result.ok) {
      setAutoProfile(uniqueProfileName(result.suggestedProfile, existingProfiles));
    } else {
      setAutoProfile("");
    }
  }

  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files?.[0] || null;
    void processFile(file);
  }

  const effectiveProfile = (customProfile ?? autoProfile).trim();
  const validProfile = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(effectiveProfile);
  const canSubmit = Boolean(inspected && inspected.ok && validProfile && !busy);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!inspected || !inspected.ok || !validProfile) return;
    const ok = await onSubmitCredential(effectiveProfile, inspected.kind, inspected.payload);
    if (ok) {
      setFileName("");
      setInspected(null);
      setAutoProfile("");
      setCustomProfile(null);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  const isWorking = busyLabel === `${service}-import`;
  let submitText = "Select credential JSON";
  if (inspected?.ok) {
    if (inspected.kind === "oauth") {
      submitText = isWorking ? "Waiting for Google" : "Sign in with Google";
    } else if (inspected.kind === "service_account") {
      submitText = isWorking ? "Importing" : "Import service account";
    } else {
      submitText = isWorking ? "Importing" : "Import OAuth token";
    }
  }

  const detectedLabel =
    inspected?.ok
      ? inspected.kind === "oauth"
        ? "Desktop OAuth"
        : inspected.kind === "service_account"
          ? "Service account"
          : "OAuth token"
      : "";

  return (
    <form className={styles.panel} onSubmit={submit}>
      <div className={styles.panelHeading}>
        <Upload aria-hidden="true" size={17} />
        <div>
          <h3>Add auth profile</h3>
          <p>Drop a Google Desktop OAuth or Service Account JSON file — type and profile label are detected automatically.</p>
        </div>
      </div>

      <label
        className={cn(styles.dropzone, dragging && styles.dropzoneActive)}
        onDragOver={(event) => {
          event.preventDefault();
          if (!busy) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
      >
        <span>{service === "gsc" ? "Search Console credential JSON" : "GA4 credential JSON"}</span>
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          aria-label={service === "gsc" ? "Search Console credential JSON" : "GA4 credential JSON"}
          onChange={(event) => void processFile(event.target.files?.[0] || null)}
          disabled={busy}
        />
        <small>
          {fileName
            ? fileName
            : service === "ga4"
              ? "Drop Desktop OAuth, Service Account, or GA4 token JSON (max 128 KB)."
              : "Drop Desktop OAuth or Service Account JSON (max 128 KB)."}
        </small>
      </label>

      {inspected && inspected.ok ? (
        <div className={styles.detectedBanner} role="status">
          <div className={styles.detectedHeader}>
            <StatusPill value={detectedLabel} tone="info" />
            {"projectId" in inspected && inspected.projectId ? (
              <code>{inspected.projectId}</code>
            ) : null}
          </div>
          {inspected.kind === "service_account" ? (
            <>
              <div className={styles.detectedPrincipal}>
                <code>{inspected.clientEmail}</code>
                <CopyEmailButton email={inspected.clientEmail} />
              </div>
              <small>
                {service === "gsc"
                  ? "Grant this email access in Search Console before listing properties."
                  : "Grant this email Viewer access in Google Analytics Admin before listing properties."}
              </small>
            </>
          ) : inspected.kind === "oauth" ? (
            <small>Opens Google sign-in in your browser once so you can pick from your accessible properties.</small>
          ) : (
            <small>Imports an exported analytics.readonly token.</small>
          )}
        </div>
      ) : null}

      {inspected && !inspected.ok ? (
        <div className={styles.detectedError} role="alert">
          {inspected.message}
        </div>
      ) : null}

      {inspected?.ok ? (
        <details className={styles.advancedToggle}>
          <summary>
            Profile label: <code>{effectiveProfile || "auto"}</code> (customize)
          </summary>
          <label className={styles.field}>
            <span>Profile name</span>
            <input
              aria-label={service === "gsc" ? "GSC profile name" : "GA4 profile name"}
              value={customProfile !== null ? customProfile : autoProfile}
              onChange={(event) => setCustomProfile(event.target.value)}
              pattern="[a-zA-Z0-9][a-zA-Z0-9._\-]{0,63}"
              disabled={busy}
            />
            <small>Letters, numbers, dots, underscores, or hyphens. Used to identify this credential locally.</small>
          </label>
        </details>
      ) : null}

      <button className={styles.primary} type="submit" disabled={!canSubmit}>
        {submitText}
      </button>
    </form>
  );
}

function AuthProfileField({
  selectLabel,
  profiles,
  selectedProfile,
  activeProfile,
  busy,
  onProfileChange,
}: {
  selectLabel: string;
  profiles: Array<GoogleCredentialProfile | Ga4CredentialProfile>;
  selectedProfile: string;
  activeProfile?: GoogleCredentialProfile | Ga4CredentialProfile;
  busy: boolean;
  onProfileChange: (profile: string) => void;
}) {
  if (profiles.length === 0) {
    return <p className={styles.emptyHint}>Add or reuse an auth profile first to list properties.</p>;
  }
  if (profiles.length === 1 && activeProfile) {
    return (
      <div className={styles.profileSummary}>
        <div>
          <span>Auth profile</span>
          <strong>{activeProfile.profile} · {statusLabel(activeProfile.status)}</strong>
          {activeProfile.principal ? (
            <small className={styles.profilePrincipal}>
              <span>{activeProfile.principal}</span>
              <CopyEmailButton email={activeProfile.principal} />
            </small>
          ) : (
            <small>{activeProfile.credential_type.replaceAll("_", " ")} · updated {formatDate(activeProfile.updated_at)}</small>
          )}
        </div>
        <Status value={activeProfile.status} />
      </div>
    );
  }
  return (
    <label className={styles.field}>
      <span>Auth profile</span>
      <select
        aria-label={selectLabel}
        value={selectedProfile}
        onChange={(event) => onProfileChange(event.target.value)}
        disabled={busy}
      >
        {profiles.map((profile) => (
          <option value={profile.profile} key={profile.profile}>
            {profile.profile} · {statusLabel(profile.status)}
          </option>
        ))}
      </select>
      {activeProfile?.principal ? (
        <small className={styles.profilePrincipal}>
          <span>{activeProfile.principal}</span>
          <CopyEmailButton email={activeProfile.principal} />
        </small>
      ) : activeProfile ? (
        <small>{activeProfile.credential_type.replaceAll("_", " ")} · updated {formatDate(activeProfile.updated_at)}</small>
      ) : null}
    </label>
  );
}


function StoredProfilesLedger({
  ariaLabel,
  profiles,
  boundProfile,
  busy,
  onDelete,
}: {
  ariaLabel: string;
  profiles: Array<GoogleCredentialProfile | Ga4CredentialProfile>;
  boundProfile?: string | null;
  busy: boolean;
  onDelete: (profile: string) => void;
}) {
  if (!profiles.length) return null;
  return (
    <section className={styles.profileLedger} aria-label={ariaLabel}>
      <header>
        <h3>Stored profiles</h3>
        <span>Secrets hidden</span>
      </header>
      {profiles.map((profile) => (
        <div className={styles.profileRow} key={profile.profile}>
          <KeyRound aria-hidden="true" size={16} />
          <span>
            <strong>{profile.profile}</strong>
            <small className={styles.profilePrincipal}>
              <span>{profile.principal || profile.credential_type.replaceAll("_", " ")}</span>
              {profile.principal ? <CopyEmailButton email={profile.principal} /> : null}
            </small>
          </span>
          <Status value={profile.status} />
          <time>{formatDate(profile.updated_at)}</time>
          <button
            className={styles.iconDanger}
            type="button"
            aria-label={`Delete ${profile.profile} profile`}
            title={boundProfile === profile.profile ? "Disconnect this project first" : `Delete ${profile.profile}`}
            disabled={boundProfile === profile.profile || busy}
            onClick={() => {
              if (confirmAction(`Delete the ${profile.profile} credential profile? This cannot be undone.`)) {
                onDelete(profile.profile);
              }
            }}
          >
            <Trash2 aria-hidden="true" size={15} />
          </button>
        </div>
      ))}
    </section>
  );
}

type GscPanelProps = {
  projectId: string;
  projectUrl?: string;
  gsc: GoogleIntegration["gsc"];
  ga4Profiles: Ga4CredentialProfile[];
  busy: string | null;
  onImport: (profile: string, kind: "oauth" | "service_account", payload: Record<string, unknown>) => Promise<boolean>;
  onReuse: (sourceProfile: string) => Promise<void>;
  onLoadProperties: (profile: string) => Promise<GscProperty[]>;
  onBind: (profile: string, property: string) => Promise<void>;
  onUnbind: () => Promise<void>;
  onDeleteProfile: (profile: string) => Promise<void>;
  onRunEvidence: () => Promise<void>;
  onBusyChange: (value: string | null) => void;
  onError: (message: string | null) => void;
  onNotice: (message: string | null) => void;
};

export function GscPanel({
  projectId,
  projectUrl,
  gsc,
  ga4Profiles,
  busy,
  onImport,
  onReuse,
  onLoadProperties,
  onBind,
  onUnbind,
  onDeleteProfile,
  onRunEvidence,
  onBusyChange,
  onError,
  onNotice,
}: GscPanelProps) {
  const [selectedProfile, setSelectedProfile] = useState("");
  const [properties, setProperties] = useState<GscProperty[]>([]);
  const [selectedProperty, setSelectedProperty] = useState("");
  const [loadingProperties, setLoadingProperties] = useState(false);
  const [autoLoadHint, setAutoLoadHint] = useState<string | null>(null);
  const autoLoadedKey = useRef("");
  const lastBoundKey = useRef("");

  useEffect(() => {
    if (!gsc.profiles.length) {
      if (selectedProfile) setSelectedProfile("");
      return;
    }
    if (selectedProfile && gsc.profiles.some((profile) => profile.profile === selectedProfile)) return;
    const preferred =
      (gsc.binding?.profile && gsc.profiles.some((profile) => profile.profile === gsc.binding?.profile)
        ? gsc.binding.profile
        : "") ||
      gsc.profiles.find((profile) => profile.status === "ready")?.profile ||
      gsc.profiles[0]?.profile ||
      "";
    setSelectedProfile(preferred);
  }, [gsc.profiles, gsc.binding?.profile, selectedProfile]);

  useEffect(() => {
    const key = `${projectId}:${gsc.binding?.property || ""}`;
    if (lastBoundKey.current !== key) {
      lastBoundKey.current = key;
      setSelectedProperty(gsc.binding?.property || "");
    }
  }, [projectId, gsc.binding?.property]);

  const activeProfile = gsc.profiles.find((profile) => profile.profile === selectedProfile);

  function sortGscProperties(found: GscProperty[]): GscProperty[] {
    return [...found].sort((left, right) => {
      const leftCovers = gscPropertyCoversUrl(left.site_url, projectUrl) ? 0 : 1;
      const rightCovers = gscPropertyCoversUrl(right.site_url, projectUrl) ? 0 : 1;
      if (leftCovers !== rightCovers) return leftCovers - rightCovers;
      const leftDomain = left.site_url.startsWith("sc-domain:") ? 0 : 1;
      const rightDomain = right.site_url.startsWith("sc-domain:") ? 0 : 1;
      return leftDomain - rightDomain;
    });
  }

  useEffect(() => {
    if (!activeProfile || activeProfile.status !== "ready") {
      setProperties([]);
      setAutoLoadHint(null);
      return;
    }
    const key = `${projectId}:gsc:${activeProfile.profile}`;
    if (autoLoadedKey.current === key) return;
    autoLoadedKey.current = key;
    let active = true;
    setLoadingProperties(true);
    setAutoLoadHint(null);
    onLoadProperties(activeProfile.profile)
      .then((found) => {
        if (!active) return;
        const ordered = sortGscProperties(Array.isArray(found) ? found : []);
        setProperties(ordered);
        setSelectedProperty((current) => {
          if (gsc.binding?.property && ordered.some((item) => item.site_url === gsc.binding?.property)) {
            return gsc.binding.property;
          }
          if (current && ordered.some((item) => item.site_url === current)) return current;
          return pickBestGscProperty(ordered, projectUrl, gsc.binding?.property);
        });
      })
      .catch((reason) => {
        if (!active) return;
        const message = reason instanceof Error ? reason.message : "Could not list Search Console properties.";
        if (gsc.binding?.property) {
          setAutoLoadHint("Could not refresh the live property list; the existing project binding stays active.");
        } else {
          onError(message);
        }
      })
      .finally(() => {
        if (active) setLoadingProperties(false);
      });
    return () => {
      active = false;
    };
  }, [projectId, activeProfile?.profile, activeProfile?.status, projectUrl]);

  async function refreshProperties() {
    if (!activeProfile) return;
    onBusyChange("gsc-properties");
    onError(null);
    onNotice(null);
    setAutoLoadHint(null);
    setLoadingProperties(true);
    try {
      const found = await onLoadProperties(activeProfile.profile);
      const ordered = sortGscProperties(Array.isArray(found) ? found : []);
      setProperties(ordered);
      setSelectedProperty((current) => {
        if (current && ordered.some((item) => item.site_url === current)) return current;
        return pickBestGscProperty(ordered, projectUrl, gsc.binding?.property);
      });
      onNotice(
        ordered.length
          ? `${ordered.length} accessible Search Console properties loaded.`
          : "No accessible Search Console properties were found.",
      );
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : "Could not list Search Console properties.");
    } finally {
      setLoadingProperties(false);
      onBusyChange(null);
    }
  }

  const reusableFromGa4 = ga4Profiles.filter(
    (candidate) =>
      candidate.status === "ready" &&
      candidate.reusable !== false &&
      !gsc.profiles.some(
        (existing) =>
          existing.profile === candidate.profile ||
          (candidate.principal && existing.principal === candidate.principal),
      ),
  );

  const hasCoveringProperty =
    !projectUrl ||
    properties.some((property) => gscPropertyCoversUrl(property.site_url, projectUrl));
  const alreadyBound =
    Boolean(selectedProperty) &&
    selectedProperty === gsc.binding?.property &&
    selectedProfile === gsc.binding?.profile;

  return (
    <article className={styles.integration}>
      <header className={styles.integrationHeader}>
        <img className={styles.brandMark} src={gscLogo} alt="" width={22} height={22} decoding="async" />
        <div>
          <span>SEARCH EVIDENCE</span>
          <h2>Google Search Console</h2>
          <p>Reusable local auth profiles, bound separately to each SEO project.</p>
        </div>
        <Status value={gsc.status} />
      </header>

      <ConnectionSteps
        profileCount={gsc.profiles.length}
        boundLabel={gsc.binding?.property}
        status={gsc.status}
      />

      <GoogleSetupGuide service="gsc" hasProfiles={gsc.profiles.length > 0} />

      <ReuseGoogleBanner
        target="gsc"
        candidates={reusableFromGa4}
        busy={Boolean(busy)}
        onReuse={(sourceProfile) => void onReuse(sourceProfile)}
      />

      <section className={styles.gscGrid}>
        <GoogleAuthUploader
          service="gsc"
          existingProfiles={gsc.profiles.map((profile) => profile.profile)}
          busy={Boolean(busy)}
          busyLabel={busy}
          onSubmitCredential={async (profile, kind, payload) => {
            if (kind === "oauth_token") return false;
            const ok = await onImport(profile, kind, payload);
            if (ok) {
              autoLoadedKey.current = "";
              setSelectedProfile(profile);
            }
            return ok;
          }}
        />

        <section className={styles.panel}>
          <div className={styles.panelHeading}>
            <Link2 aria-hidden="true" size={17} />
            <div>
              <h3>Bind this project</h3>
              <p>Accessible properties load automatically. Only properties covering this project URL can be bound.</p>
            </div>
          </div>

          <AuthProfileField
            selectLabel="Auth profile"
            profiles={gsc.profiles}
            selectedProfile={selectedProfile}
            activeProfile={activeProfile}
            busy={Boolean(busy)}
            onProfileChange={(profile) => {
              setSelectedProfile(profile);
              setProperties([]);
              setSelectedProperty("");
            }}
          />

          <label className={styles.field}>
            <span>Search Console property</span>
            <div className={styles.propertyRow}>
              <select
                aria-label="Search Console property"
                value={selectedProperty}
                onChange={(event) => setSelectedProperty(event.target.value)}
                disabled={(!properties.length && !gsc.binding?.property) || Boolean(busy) || loadingProperties}
              >
                {properties.length ? (
                  properties.map((property) => {
                    const covers = gscPropertyCoversUrl(property.site_url, projectUrl);
                    return (
                      <option
                        key={property.site_url}
                        value={property.site_url}
                        disabled={Boolean(projectUrl) && !covers && property.site_url !== gsc.binding?.property}
                      >
                        {property.site_url} · {property.permission_level}
                        {projectUrl && !covers ? " (outside project URL)" : ""}
                      </option>
                    );
                  })
                ) : gsc.binding?.property ? (
                  <option value={gsc.binding.property}>
                    {gsc.binding.property}
                    {gsc.binding.permission_level ? ` · ${gsc.binding.permission_level}` : ""}
                    {" (bound)"}
                  </option>
                ) : (
                  <option value="">
                    {loadingProperties ? "Loading properties..." : "No properties loaded"}
                  </option>
                )}
              </select>
              <button
                type="button"
                disabled={!activeProfile || activeProfile.status !== "ready" || Boolean(busy) || loadingProperties}
                onClick={() => void refreshProperties()}
              >
                <RefreshCw aria-hidden="true" size={14} />
                {loadingProperties ? "Loading" : "Refresh properties"}
              </button>
            </div>
          </label>

          {autoLoadHint ? (
            <div className={styles.inlineNotice} data-tone="info" role="status">
              <span>{autoLoadHint}</span>
            </div>
          ) : null}

          {properties.length > 0 && !hasCoveringProperty && projectUrl ? (
            <div className={styles.inlineNotice} data-tone="warning" role="status">
              <span>
                No property on this profile covers <code>{projectUrl}</code>. Check that you connected the right account or granted access to this service account.
              </span>
            </div>
          ) : null}

          <div className={styles.actions}>
            <button
              className={styles.primary}
              type="button"
              disabled={!selectedProperty || !selectedProfile || alreadyBound || Boolean(busy)}
              onClick={() => void onBind(selectedProfile, selectedProperty)}
            >
              Bind property
            </button>
            {gsc.binding?.property ? (
              <button
                className={styles.danger}
                type="button"
                disabled={Boolean(busy)}
                onClick={() => {
                  if (confirmAction("Disconnect this Search Console property? Stored credentials and evidence will remain.")) {
                    void onUnbind();
                  }
                }}
              >
                Disconnect
              </button>
            ) : null}
          </div>
        </section>
      </section>

      <StoredProfilesLedger
        ariaLabel="GSC credential profiles"
        profiles={gsc.profiles}
        boundProfile={gsc.binding?.profile}
        busy={Boolean(busy)}
        onDelete={(profile) => void onDeleteProfile(profile)}
      />

      <div className={styles.collectRow}>
        <div>
          <SearchCheck aria-hidden="true" size={18} />
          <span>
            <strong>Collect read-only Search Console evidence</strong>
            <small>Search Analytics, Sitemap status, and a bounded URL Inspection sample.</small>
          </span>
        </div>
        <button
          className={styles.primary}
          type="button"
          disabled={gsc.status !== "ready" || Boolean(busy)}
          onClick={() => void onRunEvidence()}
        >
          {busy === "gsc-verify" ? "Queuing" : "Run GSC collection"}
        </button>
      </div>
    </article>
  );
}

type Ga4PanelProps = {
  projectId: string;
  projectUrl?: string;
  projectName?: string;
  ga4: GoogleIntegration["ga4"];
  gscProfiles: GoogleCredentialProfile[];
  busy: string | null;
  onImport: (
    profile: string,
    kind: "oauth" | "service_account" | "oauth_token",
    payload: Record<string, unknown>,
  ) => Promise<boolean>;
  onReuse: (sourceProfile: string) => Promise<void>;
  onLoadProperties: (profile: string) => Promise<Ga4Property[]>;
  onBind: (profile: string, property: string) => Promise<void>;
  onUnbind: () => Promise<void>;
  onDeleteProfile: (profile: string) => Promise<void>;
  onRunEvidence: () => Promise<void>;
  onBusyChange: (value: string | null) => void;
  onError: (message: string | null) => void;
  onNotice: (message: string | null) => void;
};

export function Ga4Panel({
  projectId,
  projectUrl,
  projectName,
  ga4,
  gscProfiles,
  busy,
  onImport,
  onReuse,
  onLoadProperties,
  onBind,
  onUnbind,
  onDeleteProfile,
  onRunEvidence,
  onBusyChange,
  onError,
  onNotice,
}: Ga4PanelProps) {
  const [selectedProfile, setSelectedProfile] = useState("");
  const [properties, setProperties] = useState<Ga4Property[]>([]);
  const [selectedProperty, setSelectedProperty] = useState("");
  const [loadingProperties, setLoadingProperties] = useState(false);
  const [autoLoadHint, setAutoLoadHint] = useState<string | null>(null);
  const autoLoadedKey = useRef("");
  const lastBoundKey = useRef("");

  useEffect(() => {
    if (!ga4.profiles.length) {
      if (selectedProfile) setSelectedProfile("");
      return;
    }
    if (selectedProfile && ga4.profiles.some((profile) => profile.profile === selectedProfile)) return;
    const preferred =
      (ga4.binding?.profile && ga4.profiles.some((profile) => profile.profile === ga4.binding?.profile)
        ? ga4.binding.profile
        : "") ||
      ga4.profiles.find((profile) => profile.status === "ready")?.profile ||
      ga4.profiles[0]?.profile ||
      "";
    setSelectedProfile(preferred);
  }, [ga4.profiles, ga4.binding?.profile, selectedProfile]);

  useEffect(() => {
    const key = `${projectId}:${ga4.binding?.property || ""}`;
    if (lastBoundKey.current !== key) {
      lastBoundKey.current = key;
      setSelectedProperty(ga4.binding?.property || "");
    }
  }, [projectId, ga4.binding?.property]);

  const activeProfile = ga4.profiles.find((profile) => profile.profile === selectedProfile);

  useEffect(() => {
    if (!activeProfile || activeProfile.status !== "ready") {
      setProperties([]);
      setAutoLoadHint(null);
      return;
    }
    const key = `${projectId}:ga4:${activeProfile.profile}`;
    if (autoLoadedKey.current === key) return;
    autoLoadedKey.current = key;
    let active = true;
    setLoadingProperties(true);
    setAutoLoadHint(null);
    onLoadProperties(activeProfile.profile)
      .then((found) => {
        if (!active) return;
        const list = Array.isArray(found) ? found : [];
        setProperties(list);
        setSelectedProperty((current) => {
          if (ga4.binding?.property && list.some((item) => item.property_id === ga4.binding?.property)) {
            return ga4.binding.property;
          }
          if (current && list.some((item) => item.property_id === current)) return current;
          return pickBestGa4Property(list, projectUrl, projectName, ga4.binding?.property);
        });
      })
      .catch((reason) => {
        if (!active) return;
        const message = reason instanceof Error ? reason.message : "Could not list GA4 properties.";
        if (ga4.binding?.property) {
          setAutoLoadHint("Could not refresh the live GA4 property list; the existing project binding stays active.");
        } else {
          onError(message);
        }
      })
      .finally(() => {
        if (active) setLoadingProperties(false);
      });
    return () => {
      active = false;
    };
  }, [projectId, activeProfile?.profile, activeProfile?.status, projectUrl, projectName]);

  async function refreshProperties() {
    if (!activeProfile) return;
    onBusyChange("ga4-properties");
    onError(null);
    onNotice(null);
    setAutoLoadHint(null);
    setLoadingProperties(true);
    try {
      const found = await onLoadProperties(activeProfile.profile);
      const list = Array.isArray(found) ? found : [];
      setProperties(list);
      setSelectedProperty((current) => {
        if (current && list.some((item) => item.property_id === current)) return current;
        return pickBestGa4Property(list, projectUrl, projectName, ga4.binding?.property);
      });
      onNotice(
        list.length
          ? `${list.length} accessible GA4 properties loaded.`
          : "No accessible GA4 properties were found.",
      );
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : "Could not list GA4 properties.");
    } finally {
      setLoadingProperties(false);
      onBusyChange(null);
    }
  }

  const reusableFromGsc = gscProfiles.filter(
    (candidate) =>
      candidate.status === "ready" &&
      candidate.reusable !== false &&
      !ga4.profiles.some(
        (existing) =>
          existing.profile === candidate.profile ||
          (candidate.principal && existing.principal === candidate.principal),
      ),
  );

  const boundLabel = ga4.binding?.property
    ? `${ga4.binding.property}${ga4.binding.display_name ? ` · ${ga4.binding.display_name}` : ""}`
    : null;
  const alreadyBound =
    Boolean(selectedProperty) &&
    selectedProperty === ga4.binding?.property &&
    selectedProfile === ga4.binding?.profile;

  return (
    <article className={styles.integration}>
      <header className={styles.integrationHeader}>
        <img className={styles.brandMark} src={ga4Logo} alt="" width={22} height={22} decoding="async" />
        <div>
          <span>ACQUISITION EVIDENCE</span>
          <h2>Google Analytics 4</h2>
          <p>Read-only analytics.readonly profile for channel and landing-page evidence, bound per project.</p>
        </div>
        <Status value={ga4.status} />
      </header>

      <ConnectionSteps
        profileCount={ga4.profiles.length}
        boundLabel={boundLabel}
        status={ga4.status}
      />

      <GoogleSetupGuide service="ga4" hasProfiles={ga4.profiles.length > 0} />

      <ReuseGoogleBanner
        target="ga4"
        candidates={reusableFromGsc}
        busy={Boolean(busy)}
        onReuse={(sourceProfile) => void onReuse(sourceProfile)}
      />

      <section className={styles.gscGrid}>
        <GoogleAuthUploader
          service="ga4"
          existingProfiles={ga4.profiles.map((profile) => profile.profile)}
          busy={Boolean(busy)}
          busyLabel={busy}
          onSubmitCredential={async (profile, kind, payload) => {
            const ok = await onImport(profile, kind, payload);
            if (ok) {
              autoLoadedKey.current = "";
              setSelectedProfile(profile);
            }
            return ok;
          }}
        />

        <section className={styles.panel}>
          <div className={styles.panelHeading}>
            <Link2 aria-hidden="true" size={17} />
            <div>
              <h3>Bind this project</h3>
              <p>Accessible GA4 properties load automatically for the selected profile.</p>
            </div>
          </div>

          <AuthProfileField
            selectLabel="GA4 auth profile"
            profiles={ga4.profiles}
            selectedProfile={selectedProfile}
            activeProfile={activeProfile}
            busy={Boolean(busy)}
            onProfileChange={(profile) => {
              setSelectedProfile(profile);
              setProperties([]);
              setSelectedProperty("");
            }}
          />

          <label className={styles.field}>
            <span>GA4 property</span>
            <div className={styles.propertyRow}>
              <select
                aria-label="GA4 property"
                value={selectedProperty}
                onChange={(event) => setSelectedProperty(event.target.value)}
                disabled={(!properties.length && !ga4.binding?.property) || Boolean(busy) || loadingProperties}
              >
                {properties.length ? (
                  properties.map((property) => (
                    <option key={property.property_id} value={property.property_id}>
                      {property.property_id} · {property.display_name} ({property.account_name})
                    </option>
                  ))
                ) : ga4.binding?.property ? (
                  <option value={ga4.binding.property}>
                    {ga4.binding.property}
                    {ga4.binding.display_name ? ` · ${ga4.binding.display_name}` : ""}
                    {" (bound)"}
                  </option>
                ) : (
                  <option value="">
                    {loadingProperties ? "Loading properties..." : "No properties loaded"}
                  </option>
                )}
              </select>
              <button
                type="button"
                disabled={!activeProfile || activeProfile.status !== "ready" || Boolean(busy) || loadingProperties}
                onClick={() => void refreshProperties()}
              >
                <RefreshCw aria-hidden="true" size={14} />
                {loadingProperties ? "Loading" : "Refresh properties"}
              </button>
            </div>
          </label>

          {autoLoadHint ? (
            <div className={styles.inlineNotice} data-tone="info" role="status">
              <span>{autoLoadHint}</span>
            </div>
          ) : null}

          <div className={styles.actions}>
            <button
              className={styles.primary}
              type="button"
              disabled={!selectedProperty || !selectedProfile || alreadyBound || Boolean(busy)}
              onClick={() => void onBind(selectedProfile, selectedProperty)}
            >
              Bind property
            </button>
            {ga4.binding?.property ? (
              <button
                className={styles.danger}
                type="button"
                disabled={Boolean(busy)}
                onClick={() => {
                  if (confirmAction("Disconnect this GA4 property? Stored credentials and evidence will remain.")) {
                    void onUnbind();
                  }
                }}
              >
                Disconnect
              </button>
            ) : null}
          </div>
        </section>
      </section>

      <StoredProfilesLedger
        ariaLabel="GA4 credential profiles"
        profiles={ga4.profiles}
        boundProfile={ga4.binding?.profile}
        busy={Boolean(busy)}
        onDelete={(profile) => void onDeleteProfile(profile)}
      />

      <div className={styles.collectRow}>
        <div>
          <BarChart3 aria-hidden="true" size={18} />
          <span>
            <strong>Collect read-only GA4 evidence</strong>
            <small>Channel overview and organic landing-page sessions, engaged sessions, and key events.</small>
          </span>
        </div>
        <button
          className={styles.primary}
          type="button"
          disabled={ga4.status !== "ready" || Boolean(busy)}
          onClick={() => void onRunEvidence()}
        >
          {busy === "ga4-verify" ? "Queuing" : "Run GA4 collection"}
        </button>
      </div>
    </article>
  );
}

import {
  Check,
  CloudDownload,
  CloudUpload,
  Eye,
  GitBranch,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Unlink,
  AlertTriangle,
} from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";

import type {
  GitBackupIntegration,
  GitBackupPreview,
  GitBackupProfile,
} from "../../api/types";
import gitLogo from "../../assets/brands/git.svg";
import { confirmAction } from "../../components/ActionButton";
import { StatusPill, statusLabel, statusTone } from "../../components/StatusPill";
import styles from "./IntegrationsPage.module.css";

const PRESET_CATEGORIES: Record<Exclude<GitBackupProfile, "custom">, Record<string, boolean>> = {
  curated: {
    core: true,
    reports: true,
    content_text: true,
    curated_audits: true,
    content_media: false,
    raw_audits: false,
  },
  "reports-only": {
    core: true,
    reports: true,
    content_text: false,
    curated_audits: false,
    content_media: false,
    raw_audits: false,
  },
  full: {
    core: true,
    reports: true,
    content_text: true,
    curated_audits: true,
    content_media: true,
    raw_audits: true,
  },
};

const PRESET_LABELS: Array<{ id: GitBackupProfile; label: string; hint: string }> = [
  { id: "curated", label: "Curated (Recommended)", hint: "Reports, text drafts, and curated metrics/latest summaries" },
  { id: "reports-only", label: "Reports only", hint: "Core project context plus reports and presentations" },
  { id: "full", label: "Full project", hint: "Includes media assets and raw crawl/GSC dumps (excluding .runtime/)" },
  { id: "custom", label: "Custom", hint: "Manually choose categories and custom patterns" },
];

function Status({ value }: { value: string }) {
  return <StatusPill value={statusLabel(value)} tone={statusTone(value, "evidence")} />;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatDate(value?: string | null): string {
  if (!value) return "Never";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

function parseLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function deriveProfile(categories: Record<string, boolean>): GitBackupProfile {
  for (const preset of ["curated", "reports-only", "full"] as const) {
    const target = PRESET_CATEGORIES[preset];
    if (Object.keys(target).every((key) => Boolean(categories[key]) === target[key])) {
      return preset;
    }
  }
  return "custom";
}

type GitBackupPanelProps = {
  projectId: string;
  backup: GitBackupIntegration;
  busy: string | null;
  onConfigure: (payload: {
    remote_url?: string | null;
    branch: string;
    profile?: GitBackupProfile;
    categories?: Record<string, boolean>;
    extra_excludes?: string[];
    extra_includes?: string[];
    max_file_mb?: number;
  }) => Promise<boolean>;
  onUpdateScope: (payload: {
    profile?: GitBackupProfile;
    categories?: Record<string, boolean>;
    extra_excludes?: string[];
    extra_includes?: string[];
    max_file_mb?: number;
    prune_ignored?: boolean;
  }) => Promise<boolean>;
  onPreviewScope: (payload: {
    profile?: GitBackupProfile;
    categories?: Record<string, boolean>;
    extra_excludes?: string[];
    extra_includes?: string[];
    max_file_mb?: number;
  }) => Promise<GitBackupPreview>;
  onVerify: () => Promise<void>;
  onPush: (message?: string) => Promise<void>;
  onPull: () => Promise<void>;
  onRefresh: () => Promise<void>;
  onDisconnect: () => Promise<void>;
  onBusyChange: (value: string | null) => void;
  onError: (message: string | null) => void;
  onNotice: (message: string | null) => void;
};

export function GitBackupPanel({
  projectId,
  backup,
  busy,
  onConfigure,
  onUpdateScope,
  onPreviewScope,
  onVerify,
  onPush,
  onPull,
  onRefresh,
  onDisconnect,
  onBusyChange,
  onError,
  onNotice,
}: GitBackupPanelProps) {
  const [remoteUrl, setRemoteUrl] = useState(backup.remote_url || "");
  const [branch, setBranch] = useState(backup.branch || "main");
  const [profile, setProfile] = useState<GitBackupProfile>(backup.scope.profile);
  const [categories, setCategories] = useState<Record<string, boolean>>(backup.scope.categories);
  const [maxFileMb, setMaxFileMb] = useState(String(backup.scope.max_file_mb));
  const [extraExcludes, setExtraExcludes] = useState((backup.scope.extra_excludes || []).join("\n"));
  const [extraIncludes, setExtraIncludes] = useState((backup.scope.extra_includes || []).join("\n"));
  const [commitMessage, setCommitMessage] = useState("");
  const [preview, setPreview] = useState<GitBackupPreview | null>(backup.preview || null);

  useEffect(() => {
    setRemoteUrl(backup.remote_url || "");
    setBranch(backup.branch || "main");
    setProfile(backup.scope.profile);
    setCategories(backup.scope.categories);
    setMaxFileMb(String(backup.scope.max_file_mb));
    setExtraExcludes((backup.scope.extra_excludes || []).join("\n"));
    setExtraIncludes((backup.scope.extra_includes || []).join("\n"));
    setPreview(backup.preview || null);
  }, [projectId, backup]);

  async function submitConfig(event: FormEvent) {
    event.preventDefault();
    const parsedMax = Number.parseInt(maxFileMb, 10);
    await onConfigure({
      remote_url: remoteUrl.trim() || null,
      branch: branch.trim() || "main",
      profile,
      categories,
      extra_excludes: parseLines(extraExcludes),
      extra_includes: parseLines(extraIncludes),
      max_file_mb: Number.isFinite(parsedMax) ? parsedMax : 50,
    });
  }

  function handlePresetChange(next: GitBackupProfile) {
    setProfile(next);
    if (next !== "custom") {
      setCategories({ ...PRESET_CATEGORIES[next] });
    }
  }

  function handleCategoryToggle(id: string, checked: boolean) {
    const nextCategories = { ...categories, [id]: checked };
    setCategories(nextCategories);
    setProfile(deriveProfile(nextCategories));
  }

  async function runPreview() {
    onBusyChange("git-backup-preview");
    onError(null);
    onNotice(null);
    try {
      const parsedMax = Number.parseInt(maxFileMb, 10);
      const result = await onPreviewScope({
        profile,
        categories,
        extra_excludes: parseLines(extraExcludes),
        extra_includes: parseLines(extraIncludes),
        max_file_mb: Number.isFinite(parsedMax) ? parsedMax : 50,
      });
      setPreview(result);
      onNotice(
        `Preview updated: ${result.eligible_files} files (${formatBytes(result.eligible_bytes)}) eligible for backup.`,
      );
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : "Could not preview backup scope.");
    } finally {
      onBusyChange(null);
    }
  }

  async function saveScope(pruneIgnored = false) {
    const parsedMax = Number.parseInt(maxFileMb, 10);
    const ok = await onUpdateScope({
      profile,
      categories,
      extra_excludes: parseLines(extraExcludes),
      extra_includes: parseLines(extraIncludes),
      max_file_mb: Number.isFinite(parsedMax) ? parsedMax : 50,
      prune_ignored: pruneIgnored,
    });
    if (ok) {
      setCommitMessage((prev) => prev);
    }
  }

  async function submitPush(event: FormEvent) {
    event.preventDefault();
    await onPush(commitMessage.trim() || undefined);
    setCommitMessage("");
  }

  return (
    <article className={styles.integration}>
      <header className={styles.integrationHeader}>
        <img className={styles.brandMark} src={gitLogo} alt="" width={22} height={22} decoding="async" />
        <div>
          <span>CLOUD BACKUP</span>
          <h2>Git Backup</h2>
          <p>
            Back up this project as an independent Git repository (separate from the main workbench repo) with
            configurable granularity.
          </p>
        </div>
        <Status value={backup.status} />
      </header>

      {!backup.applicable ? (
        <div className={styles.unavailable}>
          <p>
            <strong>Not available for the default project.</strong> <code>projects/default</code> is the distributable
            scaffold tracked by the main <code>seo-workbench</code> repository. Switch to a named project under{" "}
            <code>projects/&lt;id&gt;/</code> to bind a separate company backup repository.
          </p>
        </div>
      ) : (
        <>
          <div className={styles.ledger}>
            <div>
              <span>Remote</span>
              <strong>{backup.remote_url ? backup.remote_url : "Not configured"}</strong>
            </div>
            <div>
              <span>Branch · Profile</span>
              <strong>
                {backup.branch} · {backup.scope.profile}
              </strong>
            </div>
            <div>
              <span>Pending · Last backup</span>
              <strong>
                {backup.changes.clean ? "Clean" : `${backup.changes.total} pending`} ·{" "}
                {backup.sync.head_commit
                  ? `${backup.sync.head_commit} (${formatDate(backup.timestamps.last_push_at || backup.sync.head_committed_at)})`
                  : "No commits yet"}
              </strong>
            </div>
          </div>

          {backup.safety.forbidden_tracked.length > 0 ? (
            <div className={styles.error} role="alert" style={{ margin: "16px 24px 0" }}>
              <AlertTriangle aria-hidden="true" size={16} />
              <span>
                Security warning: forbidden runtime/environment files are tracked in Git:{" "}
                {backup.safety.forbidden_tracked.join(", ")}.
              </span>
            </div>
          ) : null}

          <div className="border-b border-separator">
            <form className={`${styles.configuration} ${styles.shopifyConfiguration}`} onSubmit={submitConfig}>
              <div className={styles.panelHeading}>
                <GitBranch aria-hidden="true" size={16} />
                <div>
                  <h3>Repository connection</h3>
                  <p>
                    Use SSH (<code>git@github.com:org/repo.git</code>) or credential-free HTTPS. Authentication relies
                    on your local SSH keys or Git credential helper.
                  </p>
                </div>
              </div>
              <div className={styles.twoFields}>
                <label className={styles.field}>
                  <span>Remote repository URL</span>
                  <input
                    aria-label="Remote repository URL"
                    type="text"
                    value={remoteUrl}
                    onChange={(event) => setRemoteUrl(event.target.value)}
                    placeholder="git@github.com:your-org/brand-seo-backup.git"
                    autoCapitalize="none"
                    spellCheck={false}
                    disabled={Boolean(busy)}
                  />
                  <small>Embedded tokens in HTTPS URLs are rejected for security.</small>
                </label>
                <label className={styles.field}>
                  <span>Branch</span>
                  <input
                    aria-label="Backup branch"
                    type="text"
                    value={branch}
                    onChange={(event) => setBranch(event.target.value)}
                    placeholder="main"
                    autoCapitalize="none"
                    spellCheck={false}
                    disabled={Boolean(busy)}
                  />
                  <small>Local Git repo lives strictly inside projects/{projectId}/.git.</small>
                </label>
              </div>
              <div className={styles.actions}>
                <button className={styles.primary} type="submit" disabled={Boolean(busy)}>
                  <Check aria-hidden="true" size={15} />
                  {busy === "git-backup-config"
                    ? "Saving"
                    : backup.initialized
                      ? "Save remote"
                      : "Initialize & connect"}
                </button>
                {backup.configured ? (
                  <button type="button" disabled={Boolean(busy)} onClick={() => void onVerify()}>
                    <RefreshCw aria-hidden="true" size={15} />
                    {busy === "git-backup-verify" ? "Verifying" : "Verify remote"}
                  </button>
                ) : null}
                {backup.configured ? (
                  <button
                    className={styles.danger}
                    type="button"
                    disabled={Boolean(busy)}
                    onClick={() => {
                      if (
                        confirmAction(
                          "Disconnect the remote backup URL? Your local files and Git history will remain intact.",
                        )
                      ) {
                        void onDisconnect();
                      }
                    }}
                  >
                    <Trash2 aria-hidden="true" size={15} />
                    Disconnect remote
                  </button>
                ) : null}
              </div>
            </form>
          </div>

          <div className="border-b border-separator p-6 grid gap-4">
            <div className={styles.panelHeading}>
              <ShieldCheck aria-hidden="true" size={16} />
              <div>
                <h3>Backup granularity & scope</h3>
                <p>
                  Choose what gets committed to the backup repo. <code>.runtime/</code> credentials/tokens and{" "}
                  <code>.env*</code> files are permanently excluded and cannot be overridden.
                </p>
              </div>
            </div>

            <div className={styles.twoFields}>
              <label className={styles.field}>
                <span>Preset</span>
                <select
                  aria-label="Backup preset"
                  value={profile}
                  onChange={(event) => handlePresetChange(event.target.value as GitBackupProfile)}
                  disabled={Boolean(busy)}
                >
                  {PRESET_LABELS.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label}
                    </option>
                  ))}
                </select>
                <small>{PRESET_LABELS.find((item) => item.id === profile)?.hint}</small>
              </label>
              <label className={styles.field}>
                <span>Max single-file size (MB)</span>
                <input
                  aria-label="Max single-file size MB"
                  type="number"
                  min={1}
                  max={500}
                  value={maxFileMb}
                  onChange={(event) => setMaxFileMb(event.target.value)}
                  disabled={Boolean(busy)}
                />
                <small>Pushes block files larger than this limit to keep the repo fast.</small>
              </label>
            </div>

            <div className="grid gap-2 md:grid-cols-2">
              {backup.categories.map((cat) => {
                const checked = Boolean(categories[cat.id]);
                return (
                  <label
                    key={cat.id}
                    className="flex items-start gap-2.5 rounded-md border border-separator bg-canvas p-3 text-xs"
                  >
                    <input
                      type="checkbox"
                      checked={cat.locked ? true : checked}
                      disabled={cat.locked || Boolean(busy)}
                      onChange={(event) => handleCategoryToggle(cat.id, event.target.checked)}
                      className="mt-0.5"
                    />
                    <span className="grid gap-0.5">
                      <strong className="font-semibold text-ink">
                        {cat.label}
                        {cat.locked ? " (always on)" : ""}
                      </strong>
                      <span className="text-[11px] leading-relaxed text-muted-foreground">{cat.description}</span>
                    </span>
                  </label>
                );
              })}
            </div>

            <div className={styles.twoFields}>
              <label className={styles.field}>
                <span>Extra exclude patterns (one per line)</span>
                <textarea
                  aria-label="Extra exclude patterns"
                  value={extraExcludes}
                  onChange={(event) => setExtraExcludes(event.target.value)}
                  placeholder="reports/tmp/\n*.zip"
                  disabled={Boolean(busy)}
                />
              </label>
              <label className={styles.field}>
                <span>Extra include patterns (one per line)</span>
                <textarea
                  aria-label="Extra include patterns"
                  value={extraIncludes}
                  onChange={(event) => setExtraIncludes(event.target.value)}
                  placeholder="audits/crux/crux-latest-summary.json"
                  disabled={Boolean(busy)}
                />
                <small>Cannot re-include .runtime/ or .env* paths.</small>
              </label>
            </div>

            {preview ? (
              <div className="rounded-md border border-separator bg-canvas p-3 text-xs grid gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong>
                    Eligible: {preview.eligible_files} files ({formatBytes(preview.eligible_bytes)})
                  </strong>
                  <span className="text-muted-foreground">
                    Excluded: {preview.ignored_files} files ({formatBytes(preview.ignored_bytes)})
                  </span>
                </div>
                {preview.oversized_files.length > 0 ? (
                  <p className="text-danger text-[11px] m-0">
                    {preview.oversized_files.length} eligible file(s) exceed {preview.scope.max_file_mb} MB:{" "}
                    {preview.oversized_files
                      .slice(0, 4)
                      .map((f) => `${f.path} (${f.size_mb} MB)`)
                      .join(", ")}
                  </p>
                ) : null}
              </div>
            ) : null}

            <div className={styles.actions}>
              <button type="button" disabled={Boolean(busy)} onClick={() => void runPreview()}>
                <Eye aria-hidden="true" size={15} />
                {busy === "git-backup-preview" ? "Previewing" : "Preview scope"}
              </button>
              <button className={styles.primary} type="button" disabled={Boolean(busy)} onClick={() => void saveScope(false)}>
                <Check aria-hidden="true" size={15} />
                {busy === "git-backup-scope" ? "Saving" : "Save scope"}
              </button>
              {backup.safety.tracked_ignored_count > 0 ? (
                <button
                  type="button"
                  disabled={Boolean(busy)}
                  onClick={() => {
                    if (
                      confirmAction(
                        `Untrack ${backup.safety.tracked_ignored_count} newly ignored file(s) from Git? Local files on disk will NOT be deleted.`,
                      )
                    ) {
                      void saveScope(true);
                    }
                  }}
                >
                  <Unlink aria-hidden="true" size={15} />
                  Untrack {backup.safety.tracked_ignored_count} ignored file(s)
                </button>
              ) : null}
            </div>
          </div>

          <form className={`${styles.configuration} ${styles.shopifyConfiguration}`} onSubmit={submitPush}>
            <div className={styles.panelHeading}>
              <CloudUpload aria-hidden="true" size={16} />
              <div>
                <h3>Cloud sync</h3>
                <p>
                  Commit eligible changes and push to <code>{backup.remote_name}/{backup.branch}</code>, or pull
                  fast-forward updates from your remote backup.
                </p>
              </div>
            </div>
            <label className={styles.field}>
              <span>Commit message (optional)</span>
              <input
                aria-label="Backup commit message"
                type="text"
                value={commitMessage}
                onChange={(event) => setCommitMessage(event.target.value)}
                placeholder={`backup(${projectId}): auto timestamp`}
                disabled={Boolean(busy)}
              />
            </label>
            <div className={styles.actions}>
              <button className={styles.primary} type="submit" disabled={!backup.configured || Boolean(busy)}>
                <CloudUpload aria-hidden="true" size={15} />
                {busy === "git-backup-push" ? "Backing up" : "Backup & push"}
              </button>
              <button type="button" disabled={!backup.configured || Boolean(busy)} onClick={() => void onPull()}>
                <CloudDownload aria-hidden="true" size={15} />
                {busy === "git-backup-pull" ? "Pulling" : "Pull updates"}
              </button>
              <button type="button" disabled={Boolean(busy)} onClick={() => void onRefresh()}>
                <RefreshCw aria-hidden="true" size={15} />
                Refresh status
              </button>
            </div>
          </form>
        </>
      )}
    </article>
  );
}

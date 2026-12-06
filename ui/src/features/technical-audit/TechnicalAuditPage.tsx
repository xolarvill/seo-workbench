import { useEffect, useState } from "react";
import { Clock3 } from "lucide-react";

import type { TechAuditSchedule } from "../../api/types";
import { updateTechAuditSchedule } from "../../api/client";
import { useTechAudit } from "../../hooks/useWorkbenchData";
import styles from "./TechnicalAuditPage.module.css";

type TechnicalAuditPageProps = {
  projectId: string;
  refreshKey: number;
};

const intervals = [15, 30, 60, 180, 720, 1440, 4320];

function formatTime(value?: string | null) {
  if (!value) return "Not run";
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(value));
}

function intervalLabel(minutes: number) {
  if (minutes < 60) return `${minutes} min`;
  if (minutes % 1440 === 0) return `${minutes / 1440} day${minutes === 1440 ? "" : "s"}`;
  return `${minutes / 60} hr`;
}

function phaseLabel(phase?: string) {
  return ({ robots: "Preparing crawl", sitemap: "Loading sitemaps", crawl: "Crawling URLs", finalizing: "Saving raw evidence", processing: "Normalizing issues", complete: "Crawl complete", failed: "Crawl failed" } as Record<string, string>)[phase || ""] || "Starting crawl";
}

function formatElapsed(seconds?: number) {
  if (seconds === undefined) return "—";
  const total = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(total / 60);
  return minutes ? `${minutes}m ${total % 60}s` : `${total}s`;
}

export function TechnicalAuditSchedule({ projectId, refreshKey }: TechnicalAuditPageProps) {
  const { data, error, refresh } = useTechAudit(projectId, refreshKey);
  const [enabled, setEnabled] = useState(false);
  const [everyMinutes, setEveryMinutes] = useState(60);
  const [notifyRole, setNotifyRole] = useState("");
  const [profile, setProfile] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (!data) return;
    setEnabled(Boolean(data.schedule.enabled));
    setEveryMinutes(data.schedule.every_minutes || 60);
    setNotifyRole(data.schedule.notify_role || "");
    setProfile(data.schedule.profile || "");
  }, [data]);

  const saveSchedule = () => {
    setActionError(null);
    const payload: TechAuditSchedule = { enabled, every_minutes: everyMinutes, notify_role: notifyRole.trim(), profile: profile.trim() };
    updateTechAuditSchedule(projectId, payload).then(refresh).catch((reason: Error) => setActionError(reason.message));
  };

  const liveRun = data?.run?.status === "running" ? data.run : null;
  return (
    <section className={styles.page} aria-labelledby="technical-audit-heading">
      <h1 id="technical-audit-heading" className="srOnly">Technical audit schedule</h1>
      {error || actionError ? <p className={styles.error} role="alert">{error || actionError}</p> : null}

      {liveRun ? (() => {
        const determinate = Boolean(liveRun.max_urls);
        const progress = determinate ? Math.min(100, Math.round(((liveRun.processed_urls || 0) / (liveRun.max_urls || 1)) * 100)) : 0;
        return (
          <section className={styles.liveRun} aria-live="polite" aria-label="Crawl progress">
            <div className={styles.liveRunTop}>
              <span className={styles.spinner} aria-hidden="true" />
              <div><span className={styles.eyebrow}>Live crawl</span><strong>{phaseLabel(liveRun.phase)}</strong><small>{formatElapsed(liveRun.elapsed_seconds)} · {liveRun.run_id || "current run"}</small></div>
              <b>{liveRun.processed_urls || 0}{liveRun.max_urls ? ` / ${liveRun.max_urls}` : ""}</b>
            </div>
            <div className={styles.progressTrack} data-indeterminate={determinate ? "false" : "true"} role="progressbar" aria-valuemin={0} aria-valuemax={determinate ? liveRun.max_urls : undefined} aria-valuenow={determinate ? liveRun.processed_urls || 0 : undefined} aria-label={phaseLabel(liveRun.phase)}><span style={{ transform: `scaleX(${progress / 100})` }} /></div>
            <p>{liveRun.sitemap_count ? `${liveRun.sitemap_count} sitemaps loaded · ${liveRun.discovered_urls || 0} unique URLs discovered · ${liveRun.queued_remaining || 0} queued` : "Preparing robots.txt and sitemap discovery"}{liveRun.error_count ? ` · ${liveRun.error_count} errors` : ""}</p>
          </section>
        );
      })() : null}

      <div className={styles.singleColumn}>
        <section className={styles.card} aria-labelledby="schedule-heading">
          <div className={styles.cardHeading}><div><span className={styles.eyebrow}>Automation</span><h2 id="schedule-heading">Scheduled crawl</h2></div><Clock3 aria-hidden="true" size={20} /></div>
          <p className={styles.muted}>Runs the same CLI crawl and sends new high-impact issues through the bound Feishu profile.</p>
          <label className={styles.switchRow}><input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} /><span>{enabled ? "Enabled" : "Disabled"}</span></label>
          <div className={styles.formGrid}>
            <label><span>Interval</span><select value={everyMinutes} onChange={(event) => setEveryMinutes(Number(event.target.value))}>{intervals.map((value) => <option value={value} key={value}>{intervalLabel(value)}</option>)}</select></label>
            <label><span>Feishu role</span><input value={notifyRole} onChange={(event) => setNotifyRole(event.target.value)} placeholder="Optional, e.g. seo" /></label>
            <label><span>Profile</span><input value={profile} onChange={(event) => setProfile(event.target.value)} placeholder="Required when a Feishu role is set" /></label>
          </div>
          <div className={styles.scheduleFooter}><small>Next run: {formatTime(data?.schedule.next_run_at)}</small><button className={styles.secondaryButton} type="button" onClick={saveSchedule}>Save schedule</button></div>
          <p className={styles.note}>The local UI scheduler runs while this workbench process is open. The saved schedule remains available to the CLI for cron or launchd.</p>
        </section>
      </div>
    </section>
  );
}

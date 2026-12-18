import { Activity, BarChart3, Gauge, GitCompareArrows, Globe2, SearchCheck, ServerCog } from "lucide-react";

import type { Job } from "../../api/types";
import { Drawer } from "../../components/Drawer";
import styles from "./ActionPanel.module.css";

const actions = [
  { id: "tech-audit", label: "Technical audit", detail: "Crawl the URL inventory and evaluate deterministic SEO rules.", icon: SearchCheck },
  { id: "evidence", label: "Basic evidence", detail: "Fetch raw HTML, redirects, metadata and route samples.", icon: Globe2 },
  { id: "technology", label: "Technology", detail: "Detect runtime technologies and explain SEO architecture impact.", icon: ServerCog },
  { id: "performance", label: "Lighthouse", detail: "Run the reliable multi-run lab performance benchmark.", icon: Gauge },
  { id: "crux", label: "CrUX field data", detail: "Collect current and historical real-user performance.", icon: Activity },
  { id: "gsc", label: "Search Console", detail: "Collect read-only performance, indexing and Sitemap evidence.", icon: SearchCheck },
  { id: "statistics-collect", label: "Statistical evidence", detail: "Collect comparable GSC, GA4 and Shopify evidence and refresh statistical guidance.", icon: BarChart3 },
  { id: "audit-diff", label: "Audit diff", detail: "Compare the latest compatible evidence snapshots.", icon: GitCompareArrows },
];

export function ActionPanel({ open, jobs, onClose, onRun }: { open: boolean; jobs: Job[]; onClose: () => void; onRun: (action: string) => void }) {
  const running = jobs.find((job) => job.status === "running" || job.status === "queued");
  const latest = jobs[0];
  return (
    <Drawer
      open={open}
      size="sm"
      label="Run audit evidence"
      closeLabel="Close"
      eyebrow="Local execution"
      title="Run audit evidence"
      description="Each collector runs as the same project-scoped CLI command an agent would use."
      onClose={onClose}
    >
      <div className={styles.actions}>
        {actions.map(({ id, label, detail, icon: Icon }) => (
          <button type="button" key={id} onClick={() => onRun(id)} disabled={Boolean(running)}>
            <Icon aria-hidden="true" size={19} strokeWidth={1.5} />
            <span><strong>{label}</strong><small>{detail}</small></span>
            <b>{running?.action === id ? "Running" : "Run"}</b>
          </button>
        ))}
      </div>
      {latest ? (
        <section className={styles.latest} aria-live="polite">
          <span>Latest task</span><strong>{latest.action}</strong><b data-status={latest.status}>{latest.status}</b>
          {latest.output ? <details><summary>Task output</summary><pre>{latest.output}</pre></details> : null}
        </section>
      ) : null}
    </Drawer>
  );
}

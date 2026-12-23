import { Badge } from "@/components/ui/badge";

export type StatusContext = "urgency" | "status" | "evidence" | "http";
export type StatusTone = "danger" | "warning" | "info" | "success" | "neutral";

const statusLabels: Record<string, string> = {
  ok: "Ready",
  ready: "Ready",
  complete: "Ready",
  not_collected: "Not collected",
  partial: "Partial",
  needs_key: "Needs key",
  needs_auth: "Needs authentication",
  needs_config: "Needs configuration",
  configured_unverified: "Configured, unverified",
  invalid_connection: "Invalid connection",
  not_bound: "Not bound",
  reauth_required: "Reauthentication required",
  incomplete: "Incomplete",
  unsafe_path: "Unsafe path",
  missing_profile: "Profile missing",
  invalid_binding: "Invalid binding",
  needs_credentials: "Needs credentials",
  needs_tracking: "Needs tracking",
  needs_sync: "Needs sync",
  local_only: "Local only",
  warning: "Warning",
  git_missing: "Git missing",
  expired: "Expired",
  invalid: "Invalid credentials",
  not_applicable: "Not applicable",
  missing: "No data",
  failed: "Failed",
  no_data: "No data",
};

function normalized(value: unknown) {
  return String(value ?? "").trim().toLowerCase().replaceAll(" ", "_");
}

export function statusLabel(value: unknown) {
  const text = normalized(value);
  return statusLabels[text] || String(value ?? "").trim().replaceAll("_", " ") || "No data";
}

export function statusTone(value: unknown, context: StatusContext): StatusTone {
  const text = normalized(value);
  if (context === "http") {
    const code = Number(value);
    if (code >= 200 && code < 300) return "success";
    if (code >= 300 && code < 400) return "warning";
    if (code >= 400) return "danger";
    return "neutral";
  }
  if (context === "urgency") return ({ critical: "danger", high: "warning", medium: "info", low: "neutral" } as Record<string, StatusTone>)[text] || "neutral";
  if (context === "evidence") {
    if (["needs_config", "configured_unverified"].includes(text)) return "warning";
    if (text === "invalid_connection") return "danger";
    if (["ok", "comparable", "complete", "succeeded", "ready", "strong", "stable", "verified"].includes(text)) return "success";
    if (["partial", "needs_refresh", "needs_key", "needs_auth", "needs_tracking", "needs_sync", "local_only", "warning", "not_bound", "reauth_required", "incomplete", "expired", "review", "possible_measurement_break", "decrease", "decreasing", "uncertain", "anomaly", "yes"].includes(text)) return "warning";
    if (["incomparable", "insufficient_data", "error", "failed", "invalid", "unsafe_path", "invalid_binding", "missing_profile", "git_missing"].includes(text)) return "danger";
    if (["no_data", "not_observed", "not_collected", "no_snapshot", "unknown", "needs_credentials", "not_applicable", ""].includes(text)) return "neutral";
    return "info";
  }
  if (["prioritize", "researched", "mapped", "live", "measured", "handed_off"].includes(text)) return "success";
  if (["unreviewed", "hold", "discovered", "in_production", "needs_decision", "needs_mapping", "demand_check", "held"].includes(text)) return "warning";
  if (text === "drop" || text === "dropped") return "danger";
  if (["fixed", "verified", "resolved", "done", "reviewed", "accepted", "active", "completed", "defend", "approved", "indexed", "succeeded", "complete"].includes(text)) return "success";
  if (["critical", "error", "failed", "blocked", "rejected", "indexing_issue", "cancelled", "revoked"].includes(text)) return "danger";
  if (["high", "planned", "in_progress", "rolling_out", "review", "refresh", "consolidate_review", "revision_requested", "submitted_for_indexing"].includes(text)) return "warning";
  if (["proposed", "superseded", "archived", "not_collected", "not_observed", "no_snapshot", "insufficient_data", "monitor", "wait_for_data"].includes(text)) return "neutral";
  return "info";
}

/** Shared status pill: shadcn Badge with `statusPill` and `data-tone` styling hooks. */
export function StatusPill({ value, context = "status", tone }: { value: unknown; context?: StatusContext; tone?: StatusTone }) {
  const label = String(value ?? "").trim().replaceAll("_", " ") || "No data";
  const resolved = tone || statusTone(value, context);
  return <Badge variant={resolved} data-tone={resolved} className="statusPill min-h-[22px]">{label}</Badge>;
}

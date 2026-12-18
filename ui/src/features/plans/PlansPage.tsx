import { Check, ChevronDown, ChevronRight, ClipboardList, ExternalLink, FileText, Filter, GitCommitVertical, Plus, Trash2 } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import {
  createPlan,
  createPlanItem,
  deletePlan,
  deletePlanItem,
  fetchPlansBoard,
  updatePlan,
  updatePlanItem,
} from "../../api/client";
import type {
  PlanItemPriority,
  PlanItemRecord,
  PlanItemStatus,
  PlanRecord,
  PlanStatus,
  PlansBoardResponse,
} from "../../api/types";
import { confirmAction } from "../../components/ActionButton";
import { Drawer } from "../../components/Drawer";
import { HelpTooltip } from "../../components/HelpTooltip";
import { StatusPill } from "../../components/StatusPill";
import { TableHover } from "../../components/TableHover";
import {
  ExpandingSearch,
  FilterChips,
  GhostPopover,
  WorkbenchFrame,
  WorkbenchTabs,
  chrome,
  type FilterChip,
  type WorkbenchTab,
} from "../../components/WorkbenchChrome";
import { useSeoChanges, useViewData } from "../../hooks/useWorkbenchData";
import styles from "./PlansPage.module.css";

type Props = {
  projectId: string;
  refreshKey: number;
  onOpenFile: (path: string) => void;
};

type DeskTab = "plans" | "compare" | "tasks";
type PlanScope = "active" | "all" | "closed";

type DrawerState =
  | { kind: "plan"; planId?: string }
  | { kind: "item"; itemId?: string; defaultPlanId?: string }
  | null;

const EMPTY_PARAMS: Record<string, never> = {};

const ACTIVE_PLAN_STATUSES = new Set<PlanStatus>(["ongoing", "proposed"]);
const PLAN_SORT_ORDER: Record<PlanStatus, number> = {
  ongoing: 0,
  proposed: 1,
  done: 2,
  superseded: 3,
  cancelled: 4,
  archived: 5,
};

const ITEM_STATUS_COLUMNS: Array<{ id: PlanItemStatus; label: string }> = [
  { id: "proposed", label: "Proposed" },
  { id: "accepted", label: "Accepted" },
  { id: "in_progress", label: "In progress" },
  { id: "blocked", label: "Blocked" },
  { id: "done", label: "Done" },
];

const PRIORITIES: PlanItemPriority[] = ["critical", "high", "medium", "low"];
const PLAN_STATUSES: PlanStatus[] = ["proposed", "ongoing", "done", "cancelled", "superseded", "archived"];
const LEVERAGES = ["OWN", "CLAIM", "EARN", "CORRECT"];

function fetchBoard(projectId: string, _params: Record<string, never>) {
  return fetchPlansBoard(projectId);
}

function splitTokens(raw: string): string[] {
  return raw
    .split(/[\n,]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function isLocalReportPath(ref: string): boolean {
  return !/^https?:\/\//i.test(ref) && (ref.endsWith(".md") || ref.endsWith(".html") || ref.includes("/"));
}

function formatDateTime(value?: string): string {
  if (!value) return "—";
  try {
    return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(value));
  } catch {
    return value;
  }
}

function formatDateShort(value?: string): string {
  if (!value) return "—";
  try {
    return new Intl.DateTimeFormat(undefined, { year: "numeric", month: "short", day: "numeric" }).format(new Date(value));
  } catch {
    return value;
  }
}

export function PlansPage({ projectId, refreshKey, onOpenFile }: Props) {
  const { data: board, error: loadError, loading, setData: setBoard } = useViewData(
    projectId,
    EMPTY_PARAMS,
    refreshKey,
    fetchBoard,
  );
  const { data: changesData } = useSeoChanges(projectId, refreshKey);

  const [tab, setTab] = useState<DeskTab>("plans");
  const [scope, setScope] = useState<PlanScope>("active");
  const [expandedPlans, setExpandedPlans] = useState<Record<string, boolean>>({});
  const [query, setQuery] = useState("");
  const [planFilter, setPlanFilter] = useState("");
  const [planStatusFilter, setPlanStatusFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [leverageFilter, setLeverageFilter] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [sourceFilter, setSourceFilter] = useState("");
  const [drawer, setDrawer] = useState<DrawerState>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const plans = board?.plans || [];
  const items = board?.items || [];
  const changes = changesData?.changes || [];

  const planById = useMemo(() => new Map(plans.map((p) => [p.id, p])), [plans]);

  const sources = useMemo(() => {
    const seen = new Set<string>();
    plans.forEach((plan) => {
      if (plan.source_agent) seen.add(plan.source_agent);
      if (plan.skill) seen.add(plan.skill);
    });
    return [...seen].sort();
  }, [plans]);

  const leverages = useMemo(() => {
    const seen = new Set<string>(LEVERAGES);
    items.forEach((item) => {
      if (item.leverage) seen.add(item.leverage);
    });
    return [...seen];
  }, [items]);

  const hasExplicitPlanScope = Boolean(planFilter || planStatusFilter);

  const matchesScope = (planStatus: PlanStatus | undefined): boolean => {
    if (hasExplicitPlanScope || scope === "all") return true;
    const isActive = planStatus ? ACTIVE_PLAN_STATUSES.has(planStatus) : true;
    return scope === "active" ? isActive : !isActive;
  };

  const filteredItems = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return items.filter((item) => {
      const parentStatus = planById.get(item.plan_id)?.status;
      if (!matchesScope(parentStatus)) return false;
      if (planFilter && item.plan_id !== planFilter) return false;
      if (planStatusFilter && parentStatus !== planStatusFilter) return false;
      if (statusFilter && item.status !== statusFilter) return false;
      if (leverageFilter && item.leverage.toLowerCase() !== leverageFilter.toLowerCase()) return false;
      if (priorityFilter && item.priority !== priorityFilter) return false;
      if (sourceFilter) {
        const src = `${item.source_agent || ""} ${item.skill || ""}`.toLowerCase();
        if (!src.includes(sourceFilter.toLowerCase())) return false;
      }
      if (!needle) return true;
      const haystack = [
        item.id,
        item.title,
        item.description,
        item.owner,
        item.plan_title || "",
        item.source_agent || "",
        item.skill || "",
        ...item.urls,
        ...item.keywords,
        ...item.change_ids,
      ].join(" ").toLowerCase();
      return haystack.includes(needle);
    });
  }, [items, planById, scope, hasExplicitPlanScope, planFilter, planStatusFilter, statusFilter, leverageFilter, priorityFilter, sourceFilter, query]);

  const hasItemFilters = Boolean(statusFilter || leverageFilter || priorityFilter);

  const scopedPlans = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const filteredItemPlanIds = new Set(filteredItems.map((i) => i.plan_id));
    return plans
      .filter((plan) => {
        if (!matchesScope(plan.status)) return false;
        if (planFilter && plan.id !== planFilter) return false;
        if (planStatusFilter && plan.status !== planStatusFilter) return false;
        if (sourceFilter) {
          const src = `${plan.source_agent} ${plan.skill}`.toLowerCase();
          if (!src.includes(sourceFilter.toLowerCase())) return false;
        }
        if (hasItemFilters && !filteredItemPlanIds.has(plan.id)) return false;
        if (needle) {
          const planText = `${plan.title} ${plan.goal} ${plan.summary} ${plan.source_agent} ${plan.skill} ${plan.evidence_refs.join(" ")}`.toLowerCase();
          const hasMatchingItem = items.some(
            (i) => i.plan_id === plan.id && `${i.title} ${i.urls.join(" ")} ${i.keywords.join(" ")}`.toLowerCase().includes(needle),
          );
          if (!planText.includes(needle) && !hasMatchingItem) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const rank = (PLAN_SORT_ORDER[a.status] ?? 9) - (PLAN_SORT_ORDER[b.status] ?? 9);
        if (rank !== 0) return rank;
        return (b.created_at || "").localeCompare(a.created_at || "");
      });
  }, [plans, items, filteredItems, scope, hasExplicitPlanScope, hasItemFilters, planFilter, planStatusFilter, sourceFilter, query]);

  const groupedComparison = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const groups = new Map<string, { goalKey: string; goal: string; plans: PlanRecord[] }>();
    plans.forEach((plan) => {
      if (planFilter && plan.id !== planFilter) return;
      if (planStatusFilter && plan.status !== planStatusFilter) return;
      if (sourceFilter) {
        const src = `${plan.source_agent} ${plan.skill}`.toLowerCase();
        if (!src.includes(sourceFilter.toLowerCase())) return;
      }
      if (needle) {
        const planText = `${plan.title} ${plan.goal} ${plan.summary} ${plan.source_agent} ${plan.skill}`.toLowerCase();
        const hasMatchingItem = items.some(
          (i) => i.plan_id === plan.id && `${i.title} ${i.urls.join(" ")} ${i.keywords.join(" ")}`.toLowerCase().includes(needle),
        );
        if (!planText.includes(needle) && !hasMatchingItem) return;
      }
      const key = plan.goal_key || "general";
      const existing = groups.get(key);
      if (existing) existing.plans.push(plan);
      else groups.set(key, { goalKey: key, goal: plan.goal, plans: [plan] });
    });
    return [...groups.values()];
  }, [plans, items, planFilter, planStatusFilter, sourceFilter, query]);

  const togglePlanMilestones = (planId: string, currentlyExpanded: boolean) => {
    setExpandedPlans((prev) => ({ ...prev, [planId]: !currentlyExpanded }));
  };

  const reloadBoard = async () => {
    const fresh = await fetchPlansBoard(projectId);
    setBoard(fresh);
  };

  const handleQuickItemStatus = async (item: PlanItemRecord, nextStatus: PlanItemStatus) => {
    if (item.status === nextStatus) return;
    setActionError(null);
    setSaving(true);
    try {
      await updatePlanItem(projectId, item.id, {
        status: nextStatus,
        actor: "operator",
        base_revision: board?.revision,
      });
      await reloadBoard();
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setSaving(false);
    }
  };

  const handleQuickPlanStatus = async (plan: PlanRecord, nextStatus: PlanStatus) => {
    if (plan.status === nextStatus) return;
    setActionError(null);
    setSaving(true);
    try {
      await updatePlan(projectId, plan.id, {
        status: nextStatus,
        actor: "operator",
        base_revision: board?.revision,
      });
      await reloadBoard();
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setSaving(false);
    }
  };

  const handleAcceptPlan = async (plan: PlanRecord, supersedeSiblings: boolean) => {
    setActionError(null);
    setSaving(true);
    try {
      await updatePlan(projectId, plan.id, {
        status: "ongoing",
        supersede_siblings: supersedeSiblings,
        actor: "operator",
        base_revision: board?.revision,
      });
      await reloadBoard();
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setSaving(false);
    }
  };

  const filterChips: FilterChip[] = [
    planFilter ? { key: "plan", label: "Plan", value: planById.get(planFilter)?.title || planFilter, onRemove: () => setPlanFilter("") } : null,
    planStatusFilter ? { key: "planStatus", label: "Plan status", value: planStatusFilter, onRemove: () => setPlanStatusFilter("") } : null,
    statusFilter ? { key: "status", label: "Status", value: statusFilter.replaceAll("_", " "), onRemove: () => setStatusFilter("") } : null,
    leverageFilter ? { key: "leverage", label: "Leverage", value: leverageFilter, onRemove: () => setLeverageFilter("") } : null,
    priorityFilter ? { key: "priority", label: "Priority", value: priorityFilter, onRemove: () => setPriorityFilter("") } : null,
    sourceFilter ? { key: "source", label: "Source", value: sourceFilter, onRemove: () => setSourceFilter("") } : null,
  ].filter((chip): chip is FilterChip => Boolean(chip));

  const clearFilters = () => {
    setQuery("");
    setPlanFilter("");
    setPlanStatusFilter("");
    setStatusFilter("");
    setLeverageFilter("");
    setPriorityFilter("");
    setSourceFilter("");
  };

  const tabs: WorkbenchTab<DeskTab>[] = [
    { id: "plans", label: "Plans", count: scopedPlans.length },
    { id: "compare", label: "Compare", count: groupedComparison.length },
    { id: "tasks", label: "Tasks", count: filteredItems.length },
  ];

  const editingPlan = drawer?.kind === "plan" && drawer.planId ? planById.get(drawer.planId) || null : null;
  const editingItem = drawer?.kind === "item" && drawer.itemId ? items.find((i) => i.id === drawer.itemId) || null : null;

  const activeError = actionError || loadError;
  const ongoingCount = plans.filter((p) => p.status === "ongoing").length;
  const doneCount = plans.filter((p) => p.status === "done").length;
  const cancelledCount = plans.filter((p) => p.status === "cancelled").length;
  const supersededCount = plans.filter((p) => p.status === "superseded").length;
  const activePlansCount = plans.filter((p) => ACTIVE_PLAN_STATUSES.has(p.status)).length;
  const closedPlans = plans.filter((p) => !ACTIVE_PLAN_STATUSES.has(p.status));
  const closedBreakdown = [
    doneCount ? `${doneCount} done` : "",
    supersededCount ? `${supersededCount} superseded` : "",
    cancelledCount ? `${cancelledCount} cancelled` : "",
  ].filter(Boolean).join(", ");

  return (
    <section className={styles.page} aria-labelledby="plans-heading">
      <h1 id="plans-heading" className="srOnly">Plans</h1>
      <WorkbenchFrame
        busy={loading || saving}
        chips={filterChips.length ? <FilterChips chips={filterChips} onClear={clearFilters} /> : null}
        above={activeError ? <p className={styles.error} role="alert">{activeError}</p> : null}
        bar={
          <>
            <div className={chrome.left}>
              <span className={chrome.barTitle}>Plans</span>
              <HelpTooltip label="Strategy plans board">
                Persistent workspace for strategy plans across agents and skills. Capture competing options, assign OWN/CLAIM/EARN/CORRECT tasks, and link completed items to shipped SEO changes.
              </HelpTooltip>
              <span className={chrome.divider} />
              <WorkbenchTabs label="Plan view" value={tab} items={tabs} onChange={setTab} />
            </div>
            <div className={chrome.right}>
              <ExpandingSearch label="Search plans and tasks" value={query} onChange={setQuery} placeholder="Task, URL, keyword, or source" />
              <GhostPopover
                label="Filter plans and tasks"
                align="end"
                badge={filterChips.length || undefined}
                trigger={<Filter aria-hidden="true" size={15} />}
                panelClassName={chrome.filtersPanel}
              >
                <div className={chrome.fields}>
                  <label className={chrome.field}>
                    <span>Plan</span>
                    <select value={planFilter} onChange={(e) => setPlanFilter(e.target.value)}>
                      <option value="">All plans</option>
                      {plans.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
                    </select>
                  </label>
                  <label className={chrome.field}>
                    <span>Plan status</span>
                    <select value={planStatusFilter} onChange={(e) => setPlanStatusFilter(e.target.value)}>
                      <option value="">All plan statuses</option>
                      {PLAN_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </label>
                  <label className={chrome.field}>
                    <span>Milestone status</span>
                    <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                      <option value="">All statuses</option>
                      {ITEM_STATUS_COLUMNS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                    </select>
                  </label>
                  <label className={chrome.field}>
                    <span>Leverage</span>
                    <select value={leverageFilter} onChange={(e) => setLeverageFilter(e.target.value)}>
                      <option value="">All categories</option>
                      {leverages.map((l) => <option key={l} value={l}>{l}</option>)}
                    </select>
                  </label>
                  <label className={chrome.field}>
                    <span>Priority</span>
                    <select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)}>
                      <option value="">All priorities</option>
                      {PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
                    </select>
                  </label>
                  <label className={chrome.field}>
                    <span>Source</span>
                    <select value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value)}>
                      <option value="">All agents / skills</option>
                      {sources.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </label>
                </div>
                <div className={chrome.popoverActions}>
                  <span>{filterChips.length ? `${filterChips.length} applied` : "No filters"}</span>
                  {filterChips.length || query ? <button type="button" className={chrome.textAction} onClick={clearFilters}>Clear all</button> : null}
                </div>
              </GhostPopover>
              <span className={chrome.divider} />
              <button type="button" className={`${styles.dockAction} ${styles.dockActionPrimary}`} onClick={() => setDrawer({ kind: "plan" })}>
                <Plus size={13} aria-hidden="true" />
                New plan
              </button>
            </div>
          </>
        }
        footer={
          <>
            <div className={chrome.footerLeft}>
              <span className={chrome.metric}><b>{plans.length}</b> plans</span>
              <span className={chrome.metricSeparator}>·</span>
              <span className={chrome.metric}><b>{ongoingCount}</b> ongoing</span>
              <span className={chrome.metricSeparator}>·</span>
              <span className={chrome.metric}><b>{doneCount}</b> done</span>
              {cancelledCount > 0 ? (
                <>
                  <span className={chrome.metricSeparator}>·</span>
                  <span className={chrome.metric}><b>{cancelledCount}</b> cancelled</span>
                </>
              ) : null}
              {supersededCount > 0 ? (
                <>
                  <span className={chrome.metricSeparator}>·</span>
                  <span className={chrome.metric}><b>{supersededCount}</b> superseded</span>
                </>
              ) : null}
            </div>
            <span className={chrome.metric}>{board?.store_path || "strategy/plans.json"}</span>
          </>
        }
      >
        {!board && loading ? (
          <div className={styles.empty}><strong>Loading plans board…</strong></div>
        ) : plans.length === 0 && items.length === 0 ? (
          <div className={styles.empty}>
            <ClipboardList size={22} />
            <strong>No strategy plans recorded yet</strong>
            <span>Save strategy plans from any agent via <code>./seo plans add</code> or create one here to trace ongoing, done, and revoked directions across sessions.</span>
            <button type="button" className={`${styles.dockAction} ${styles.dockActionPrimary}`} onClick={() => setDrawer({ kind: "plan" })}>
              <Plus size={13} aria-hidden="true" />
              Create first plan
            </button>
          </div>
        ) : tab === "plans" ? (
          <div className={styles.plansScroll} aria-label="Strategy plans focus view">
            <div className={styles.plansColumn}>
              <div className={styles.scopeBar}>
                <div className={styles.scopePills} role="group" aria-label="Plan scope">
                  <button
                    type="button"
                    className={styles.scopePill}
                    data-active={scope === "active"}
                    onClick={() => setScope("active")}
                  >
                    Active ({activePlansCount})
                  </button>
                  <button
                    type="button"
                    className={styles.scopePill}
                    data-active={scope === "all"}
                    onClick={() => setScope("all")}
                  >
                    All ({plans.length})
                  </button>
                  <button
                    type="button"
                    className={styles.scopePill}
                    data-active={scope === "closed"}
                    onClick={() => setScope("closed")}
                  >
                    Closed ({closedPlans.length})
                  </button>
                </div>
                <span className={styles.scopeCount}>
                  Showing {scopedPlans.length} of {plans.length} plans
                </span>
              </div>

              {scopedPlans.length === 0 ? (
                <div className={styles.empty}>
                  <ClipboardList size={20} />
                  <strong>No plans in this scope</strong>
                  <span>Switch scope or clear active filters to inspect other plans.</span>
                  <div style={{ display: "flex", gap: 8 }}>
                    {scope !== "all" ? (
                      <button type="button" className={styles.miniButton} onClick={() => setScope("all")}>
                        Show all plans
                      </button>
                    ) : null}
                    {filterChips.length || query ? (
                      <button type="button" className={styles.miniButton} onClick={clearFilters}>
                        Clear filters
                      </button>
                    ) : null}
                  </div>
                </div>
              ) : scopedPlans.map((plan) => {
                const planItems = items.filter((item) => item.plan_id === plan.id);
                const doneMilestones = planItems.filter((item) => item.status === "done").length;
                const pct = planItems.length > 0 ? Math.round((doneMilestones / planItems.length) * 100) : 0;
                const changeIds = new Set(planItems.flatMap((item) => item.change_ids));
                const isExpanded = Boolean(expandedPlans[plan.id]);
                const milestoneCountLabel = `${planItems.length} milestone${planItems.length === 1 ? "" : "s"}`;

                return (
                  <article key={plan.id} className={styles.planStreamCard} data-status={plan.status}>
                    <div className={styles.planCardHeader}>
                      <div className={styles.planCardTitle}>
                        <strong>{plan.title}</strong>
                        <span className={styles.planGoalLine}>{plan.goal}</span>
                        <small>{[formatDateShort(plan.created_at), plan.source_agent, plan.skill].filter(Boolean).join(" · ")}</small>
                      </div>
                      <StatusPill value={plan.status} context="status" />
                    </div>

                    {plan.summary ? <p className={styles.planSummary}>{plan.summary}</p> : null}

                    {plan.evidence_refs.length > 0 ? (
                      <div className={styles.evidenceList}>
                        {plan.evidence_refs.map((ref) =>
                          isLocalReportPath(ref) ? (
                            <button key={ref} type="button" className={styles.evidenceLink} onClick={() => onOpenFile(ref)}>
                              <FileText size={11} aria-hidden="true" />
                              {ref}
                            </button>
                          ) : (
                            <a key={ref} className={styles.evidenceLink} href={ref} target="_blank" rel="noreferrer">
                              <ExternalLink size={11} aria-hidden="true" />
                              {ref}
                            </a>
                          ),
                        )}
                      </div>
                    ) : null}

                    <div className={styles.milestoneSummaryRow}>
                      <div className={styles.milestoneProgress}>
                        <div className={styles.progressTrack} aria-hidden="true">
                          <div className={styles.progressFill} style={{ width: `${pct}%` }} />
                        </div>
                        <span className={styles.milestoneStats}>
                          {planItems.length > 0 ? `${doneMilestones}/${planItems.length} milestones done` : "No milestones yet"}
                          {changeIds.size > 0 ? ` · ${changeIds.size} linked change${changeIds.size === 1 ? "" : "s"}` : ""}
                        </span>
                      </div>
                      {planItems.length > 0 ? (
                        <button
                          type="button"
                          className={styles.milestoneToggle}
                          aria-expanded={isExpanded}
                          onClick={() => togglePlanMilestones(plan.id, isExpanded)}
                        >
                          {isExpanded ? <ChevronDown size={12} aria-hidden="true" /> : <ChevronRight size={12} aria-hidden="true" />}
                          {isExpanded ? "Hide milestones" : `Show ${milestoneCountLabel}`}
                        </button>
                      ) : null}
                    </div>

                    {isExpanded && planItems.length > 0 ? (
                      <ul className={styles.planItemList}>
                        {planItems.map((item) => (
                          <li key={item.id} className={styles.planItemRow}>
                            <button type="button" className={styles.planItemButton} title={item.title} onClick={() => setDrawer({ kind: "item", itemId: item.id })}>
                              <span className={styles.leverageBadge} data-leverage={item.leverage}>{item.leverage}</span>
                              <span>{item.title}</span>
                            </button>
                            {item.change_ids.length > 0 ? (
                              <span className={styles.changeChip} title={item.change_ids.join(", ")}>
                                <GitCommitVertical size={10} aria-hidden="true" />
                                {item.change_ids.length}
                              </span>
                            ) : null}
                            <StatusPill value={item.status} context="status" />
                            <select
                              className={styles.quickStatus}
                              aria-label={`Status for ${item.title}`}
                              value={item.status}
                              disabled={saving}
                              onChange={(e) => void handleQuickItemStatus(item, e.target.value as PlanItemStatus)}
                            >
                              {ITEM_STATUS_COLUMNS.map((opt) => (
                                <option key={opt.id} value={opt.id}>{opt.label}</option>
                              ))}
                            </select>
                          </li>
                        ))}
                      </ul>
                    ) : null}

                    <div className={styles.planCardActions}>
                      <button type="button" className={styles.miniButton} onClick={() => setDrawer({ kind: "plan", planId: plan.id })}>
                        Edit & history
                      </button>
                      <button type="button" className={styles.miniButton} onClick={() => setDrawer({ kind: "item", defaultPlanId: plan.id })}>
                        <Plus size={11} aria-hidden="true" /> Milestone
                      </button>
                      <select
                        className={styles.planStatusSelect}
                        aria-label={`Plan status for ${plan.title}`}
                        value={plan.status}
                        disabled={saving}
                        onChange={(e) => void handleQuickPlanStatus(plan, e.target.value as PlanStatus)}
                      >
                        {PLAN_STATUSES.map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                      {plan.status === "proposed" ? (
                        <button
                          type="button"
                          className={`${styles.miniButton} ${styles.miniButtonPrimary}`}
                          disabled={saving}
                          onClick={() => void handleQuickPlanStatus(plan, "ongoing")}
                        >
                          <Check size={11} aria-hidden="true" />
                          Mark ongoing
                        </button>
                      ) : null}
                    </div>
                  </article>
                );
              })}

              {scope === "active" && !hasExplicitPlanScope && closedPlans.length > 0 ? (
                <button type="button" className={styles.closedToggleBanner} onClick={() => setScope("all")}>
                  Show {closedPlans.length} past / closed plan{closedPlans.length === 1 ? "" : "s"} ({closedBreakdown})
                </button>
              ) : null}
            </div>
          </div>
        ) : tab === "tasks" ? (
          <div className={styles.plansScroll}>
            <div className={styles.tasksColumn}>
              <div className={styles.tableScroll}>
                <TableHover>
                  <table aria-label="Strategy tasks list">
                    <thead>
                      <tr>
                        <th>Status</th>
                        <th>Priority</th>
                        <th>Leverage</th>
                        <th>Milestone</th>
                        <th>Plan / Source</th>
                        <th>Owner</th>
                        <th>URLs & Keywords</th>
                        <th>Changes</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredItems.map((item) => (
                        <tr
                          key={item.id}
                          tabIndex={0}
                          onClick={() => setDrawer({ kind: "item", itemId: item.id })}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              setDrawer({ kind: "item", itemId: item.id });
                            }
                          }}
                        >
                          <td><StatusPill value={item.status} context="status" /></td>
                          <td><StatusPill value={item.priority} context="urgency" /></td>
                          <td><span className={styles.leverageBadge} data-leverage={item.leverage}>{item.leverage}</span></td>
                          <td title={item.description || item.title}><strong>{item.title}</strong></td>
                          <td>
                            <span>{item.plan_title || item.plan_id}{item.source_agent || item.skill ? ` · ${item.source_agent || item.skill}` : ""}</span>
                            {(() => {
                              const parentStatus = planById.get(item.plan_id)?.status;
                              return parentStatus === "cancelled" || parentStatus === "superseded" ? (
                                <> <StatusPill value={parentStatus} context="status" /></>
                              ) : null;
                            })()}
                          </td>
                          <td>{item.owner || "—"}</td>
                          <td>{[...item.urls, ...item.keywords].slice(0, 2).join(", ") || "—"}</td>
                          <td>{item.change_ids.join(", ") || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </TableHover>
                {filteredItems.length === 0 ? (
                  <div className={styles.empty}>
                    <strong>No milestones match these filters</strong>
                    <button type="button" className={styles.miniButton} onClick={clearFilters}>Clear filters</button>
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        ) : (
          <div className={styles.plansScroll} aria-label="Compare strategy plans">
            <div className={styles.compareColumn}>
              {groupedComparison.map((group) => (
                <section key={group.goalKey} className={styles.goalGroup}>
                  <header className={styles.goalGroupHeader}>
                    <div>
                      <h3>{group.goal}</h3>
                      <span>goal: {group.goalKey} · {group.plans.length} plan{group.plans.length === 1 ? "" : "s"}</span>
                    </div>
                  </header>
                  <div className={styles.compareGrid}>
                    {group.plans.map((plan) => {
                      const planItems = items.filter((item) => item.plan_id === plan.id);
                      const hasSiblings = group.plans.length > 1;
                      const isExpanded = expandedPlans[plan.id] ?? planItems.length <= 3;
                      return (
                        <article key={plan.id} className={styles.planCard} data-status={plan.status}>
                          <div className={styles.planCardHeader}>
                            <div className={styles.planCardTitle}>
                              <strong>{plan.title}</strong>
                              <small>{[plan.source_agent, plan.skill, formatDateTime(plan.created_at)].filter(Boolean).join(" · ")}</small>
                            </div>
                            <StatusPill value={plan.status} context="status" />
                          </div>
                          {plan.summary ? <p className={styles.planSummary}>{plan.summary}</p> : null}
                          {plan.evidence_refs.length > 0 ? (
                            <div className={styles.evidenceList}>
                              {plan.evidence_refs.map((ref) =>
                                isLocalReportPath(ref) ? (
                                  <button key={ref} type="button" className={styles.evidenceLink} onClick={() => onOpenFile(ref)}>
                                    <FileText size={11} aria-hidden="true" />
                                    {ref}
                                  </button>
                                ) : (
                                  <a key={ref} className={styles.evidenceLink} href={ref} target="_blank" rel="noreferrer">
                                    <ExternalLink size={11} aria-hidden="true" />
                                    {ref}
                                  </a>
                                ),
                              )}
                            </div>
                          ) : null}
                          {planItems.length > 3 ? (
                            <button
                              type="button"
                              className={styles.milestoneToggle}
                              aria-expanded={isExpanded}
                              onClick={() => togglePlanMilestones(plan.id, isExpanded)}
                            >
                              {isExpanded ? <ChevronDown size={12} aria-hidden="true" /> : <ChevronRight size={12} aria-hidden="true" />}
                              {isExpanded ? "Hide milestones" : `Show ${planItems.length} milestones`}
                            </button>
                          ) : null}
                          {isExpanded ? (
                            <ul className={styles.planItemList}>
                              {planItems.map((item) => (
                                <li key={item.id} className={styles.planItemRow}>
                                  <button type="button" className={styles.planItemButton} title={item.title} onClick={() => setDrawer({ kind: "item", itemId: item.id })}>
                                    <span className={styles.leverageBadge} data-leverage={item.leverage}>{item.leverage}</span>
                                    <span>{item.title}</span>
                                  </button>
                                  <StatusPill value={item.status} context="status" />
                                  {item.status === "proposed" ? (
                                    <button
                                      type="button"
                                      className={styles.miniButton}
                                      disabled={saving}
                                      onClick={() => void handleQuickItemStatus(item, "accepted")}
                                    >
                                      Accept
                                    </button>
                                  ) : null}
                                </li>
                              ))}
                            </ul>
                          ) : null}
                          <div className={styles.planCardActions}>
                            <button type="button" className={styles.miniButton} onClick={() => setDrawer({ kind: "plan", planId: plan.id })}>
                              Edit & history
                            </button>
                            <button type="button" className={styles.miniButton} onClick={() => setDrawer({ kind: "item", defaultPlanId: plan.id })}>
                              <Plus size={11} aria-hidden="true" /> Milestone
                            </button>
                            <select
                              className={styles.planStatusSelect}
                              aria-label={`Plan status for ${plan.title}`}
                              value={plan.status}
                              disabled={saving}
                              onChange={(e) => void handleQuickPlanStatus(plan, e.target.value as PlanStatus)}
                            >
                              {PLAN_STATUSES.map((s) => (
                                <option key={s} value={s}>{s}</option>
                              ))}
                            </select>
                            {plan.status !== "ongoing" && plan.status !== "done" ? (
                              <button
                                type="button"
                                className={`${styles.miniButton} ${styles.miniButtonPrimary}`}
                                disabled={saving}
                                onClick={() => void handleAcceptPlan(plan, hasSiblings)}
                              >
                                <Check size={11} aria-hidden="true" />
                                {hasSiblings ? "Accept & supersede others" : "Mark ongoing"}
                              </button>
                            ) : null}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          </div>
        )}
      </WorkbenchFrame>

      {drawer?.kind === "plan" ? (
        <PlanDrawer
          projectId={projectId}
          plan={editingPlan}
          revision={board?.revision}
          onClose={() => setDrawer(null)}
          onOpenFile={onOpenFile}
          onSaved={async () => {
            setDrawer(null);
            await reloadBoard();
          }}
        />
      ) : null}

      {drawer?.kind === "item" ? (
        <ItemDrawer
          projectId={projectId}
          item={editingItem}
          plans={plans}
          defaultPlanId={drawer.defaultPlanId}
          changes={changes}
          revision={board?.revision}
          onClose={() => setDrawer(null)}
          onOpenFile={onOpenFile}
          onSaved={async () => {
            setDrawer(null);
            await reloadBoard();
          }}
        />
      ) : null}
    </section>
  );
}

function PlanDrawer({
  projectId,
  plan,
  revision,
  onClose,
  onOpenFile,
  onSaved,
}: {
  projectId: string;
  plan: PlanRecord | null;
  revision?: string;
  onClose: () => void;
  onOpenFile: (path: string) => void;
  onSaved: () => Promise<void>;
}) {
  const [title, setTitle] = useState(plan?.title || "");
  const [goal, setGoal] = useState(plan?.goal || "");
  const [goalKey, setGoalKey] = useState(plan?.goal_key || "");
  const [sourceAgent, setSourceAgent] = useState(plan?.source_agent || "");
  const [skill, setSkill] = useState(plan?.skill || "");
  const [status, setStatus] = useState<PlanStatus>(plan?.status || "proposed");
  const [summary, setSummary] = useState(plan?.summary || "");
  const [evidenceText, setEvidenceText] = useState((plan?.evidence_refs || []).join("\n"));
  const [notes, setNotes] = useState(plan?.notes || "");
  const [statusNote, setStatusNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const evidence_refs = splitTokens(evidenceText);
      if (plan) {
        await updatePlan(projectId, plan.id, {
          title,
          goal,
          goal_key: goalKey || undefined,
          source_agent: sourceAgent,
          skill,
          status,
          summary,
          evidence_refs,
          notes,
          actor: "operator",
          status_note: statusNote.trim() || undefined,
          base_revision: revision,
        });
      } else {
        await createPlan(projectId, {
          title,
          goal,
          goal_key: goalKey || undefined,
          source_agent: sourceAgent,
          skill,
          status,
          summary,
          evidence_refs,
          notes,
          base_revision: revision,
        });
      }
      await onSaved();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!plan || !confirmAction(`Delete plan "${plan.title}" and its tasks?`)) return;
    setSaving(true);
    setError(null);
    try {
      await deletePlan(projectId, plan.id, revision);
      await onSaved();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      setSaving(false);
    }
  };

  return (
    <Drawer
      open
      size="md"
      surface="canvas"
      label={plan ? `Edit plan ${plan.id}` : "Create strategy plan"}
      closeLabel="Close plan editor"
      eyebrow={plan ? `Plan · ${plan.id}` : "New strategy plan"}
      title={plan ? plan.title : "Add strategy plan"}
      onClose={onClose}
      footer={
        <div className={styles.drawerActions}>
          {plan ? (
            <button type="button" className={styles.dangerButton} disabled={saving} onClick={() => void handleDelete()}>
              <Trash2 size={13} aria-hidden="true" />
              Delete plan
            </button>
          ) : <span />}
          <div style={{ display: "flex", gap: 8 }}>
            <Button type="button" variant="outline" size="sm" onClick={onClose}>Cancel</Button>
            <Button type="submit" form="plan-form" size="sm" disabled={saving || !title.trim() || !goal.trim()}>
              {saving ? "Saving…" : plan ? "Save plan" : "Create plan"}
            </Button>
          </div>
        </div>
      }
    >
      <form id="plan-form" className={styles.formGrid} onSubmit={(e) => void handleSubmit(e)}>
        {error ? <p className={`${styles.error} ${styles.formFieldFull}`} role="alert">{error}</p> : null}
        <label className={`${styles.formField} ${styles.formFieldFull}`}>
          <span>Plan title</span>
          <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Q1 English organic & AI recommendation sprint" />
        </label>
        <label className={`${styles.formField} ${styles.formFieldFull}`}>
          <span>Goal</span>
          <input required value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="e.g. Reach 500 monthly organic clicks & top-3 GEO citations" />
        </label>
        <label className={styles.formField}>
          <span>Goal key (for comparison)</span>
          <input value={goalKey} onChange={(e) => setGoalKey(e.target.value)} placeholder="auto-derived from goal" />
        </label>
        <label className={styles.formField}>
          <span>Status</span>
          <select value={status} onChange={(e) => setStatus(e.target.value as PlanStatus)}>
            {PLAN_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
        <label className={styles.formField}>
          <span>Source agent / author</span>
          <input value={sourceAgent} onChange={(e) => setSourceAgent(e.target.value)} placeholder="e.g. claude-strategist" />
        </label>
        <label className={styles.formField}>
          <span>Skill</span>
          <input value={skill} onChange={(e) => setSkill(e.target.value)} placeholder="e.g. aeo-strategy" />
        </label>
        <label className={`${styles.formField} ${styles.formFieldFull}`}>
          <span>Summary</span>
          <textarea value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="Strategy thesis, trade-offs, and key priorities…" />
        </label>
        <label className={`${styles.formField} ${styles.formFieldFull}`}>
          <span>Evidence & report links (one per line)</span>
          <textarea value={evidenceText} onChange={(e) => setEvidenceText(e.target.value)} placeholder="reports/20261213_seo_growth-sprint-and-launch.md" />
        </label>
        <label className={`${styles.formField} ${styles.formFieldFull}`}>
          <span>Notes</span>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Assumptions, caveats, or review criteria…" />
        </label>
        {plan ? (
          <label className={`${styles.formField} ${styles.formFieldFull}`}>
            <span>Status change / revoke reason</span>
            <input value={statusNote} onChange={(e) => setStatusNote(e.target.value)} placeholder="Optional note explaining why status changed (e.g. cancelled due to low buyer intent)" />
          </label>
        ) : null}
      </form>
      {plan && plan.evidence_refs.length > 0 ? (
        <div className={styles.drawerSection}>
          <h4>Linked evidence</h4>
          <div className={styles.evidenceList}>
            {plan.evidence_refs.map((ref) =>
              isLocalReportPath(ref) ? (
                <button key={ref} type="button" className={styles.evidenceLink} onClick={() => onOpenFile(ref)}>
                  <FileText size={11} aria-hidden="true" /> {ref}
                </button>
              ) : (
                <a key={ref} className={styles.evidenceLink} href={ref} target="_blank" rel="noreferrer">
                  <ExternalLink size={11} aria-hidden="true" /> {ref}
                </a>
              ),
            )}
          </div>
        </div>
      ) : null}
      {plan && plan.history && plan.history.length > 0 ? (
        <div className={styles.drawerSection}>
          <h4>Plan status history</h4>
          <ul className={styles.historyList}>
            {plan.history.map((entry, idx) => (
              <li key={`${entry.at}-${idx}`}>
                <div>
                  <strong>{entry.from_status ? `${entry.from_status} -> ${entry.to_status}` : entry.to_status}</strong>
                  {entry.actor ? ` · ${entry.actor}` : ""}
                </div>
                {entry.note ? <span>{entry.note}</span> : null}
                <time>{formatDateTime(entry.at)}</time>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </Drawer>
  );
}

function ItemDrawer({
  projectId,
  item,
  plans,
  defaultPlanId,
  changes,
  revision,
  onClose,
  onOpenFile,
  onSaved,
}: {
  projectId: string;
  item: PlanItemRecord | null;
  plans: PlanRecord[];
  defaultPlanId?: string;
  changes: Array<{ id: string; status: string; hypothesis: string; changed_at: string }>;
  revision?: string;
  onClose: () => void;
  onOpenFile: (path: string) => void;
  onSaved: () => Promise<void>;
}) {
  const [planId, setPlanId] = useState(item?.plan_id || defaultPlanId || plans[0]?.id || "");
  const [title, setTitle] = useState(item?.title || "");
  const [description, setDescription] = useState(item?.description || "");
  const [leverage, setLeverage] = useState(item?.leverage || "OWN");
  const [status, setStatus] = useState<PlanItemStatus>(item?.status || "proposed");
  const [priority, setPriority] = useState<PlanItemPriority>(item?.priority || "medium");
  const [owner, setOwner] = useState(item?.owner || "");
  const [urlsText, setUrlsText] = useState((item?.urls || []).join("\n"));
  const [keywordsText, setKeywordsText] = useState((item?.keywords || []).join(", "));
  const [evidenceText, setEvidenceText] = useState((item?.evidence_refs || []).join("\n"));
  const [changeIdsText, setChangeIdsText] = useState((item?.change_ids || []).join(", "));
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const payload = {
        plan_id: planId,
        title,
        description,
        leverage,
        status,
        priority,
        owner,
        urls: splitTokens(urlsText),
        keywords: splitTokens(keywordsText),
        evidence_refs: splitTokens(evidenceText),
        change_ids: splitTokens(changeIdsText),
        actor: "operator",
        note,
        base_revision: revision,
      };
      if (item) {
        await updatePlanItem(projectId, item.id, payload);
      } else {
        await createPlanItem(projectId, payload);
      }
      await onSaved();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!item || !confirmAction(`Delete task "${item.title}"?`)) return;
    setSaving(true);
    setError(null);
    try {
      await deletePlanItem(projectId, item.id, revision);
      await onSaved();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      setSaving(false);
    }
  };

  const appendChangeId = (id: string) => {
    const existing = splitTokens(changeIdsText);
    if (!existing.includes(id)) {
      setChangeIdsText([...existing, id].join(", "));
    }
  };

  return (
    <Drawer
      open
      size="md"
      surface="canvas"
      label={item ? `Edit milestone ${item.id}` : "Add plan milestone"}
      closeLabel="Close milestone editor"
      eyebrow={item ? `Milestone · ${item.id}` : "New plan milestone"}
      title={item ? item.title : "Add milestone"}
      onClose={onClose}
      footer={
        <div className={styles.drawerActions}>
          {item ? (
            <button type="button" className={styles.dangerButton} disabled={saving} onClick={() => void handleDelete()}>
              <Trash2 size={13} aria-hidden="true" />
              Delete milestone
            </button>
          ) : <span />}
          <div style={{ display: "flex", gap: 8 }}>
            <Button type="button" variant="outline" size="sm" onClick={onClose}>Cancel</Button>
            <Button type="submit" form="plan-item-form" size="sm" disabled={saving || !title.trim() || !planId}>
              {saving ? "Saving…" : item ? "Save milestone" : "Create milestone"}
            </Button>
          </div>
        </div>
      }
    >
      <form id="plan-item-form" className={styles.formGrid} onSubmit={(e) => void handleSubmit(e)}>
        {error ? <p className={`${styles.error} ${styles.formFieldFull}`} role="alert">{error}</p> : null}
        <label className={`${styles.formField} ${styles.formFieldFull}`}>
          <span>Plan</span>
          <select value={planId} onChange={(e) => setPlanId(e.target.value)}>
            {plans.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
          </select>
        </label>
        <label className={`${styles.formField} ${styles.formFieldFull}`}>
          <span>Task title</span>
          <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Consolidate /de and /fr locales via 301 redirects" />
        </label>
        <label className={styles.formField}>
          <span>Status</span>
          <select value={status} onChange={(e) => setStatus(e.target.value as PlanItemStatus)}>
            {ITEM_STATUS_COLUMNS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </label>
        <label className={styles.formField}>
          <span>Priority</span>
          <select value={priority} onChange={(e) => setPriority(e.target.value as PlanItemPriority)}>
            {PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </label>
        <label className={styles.formField}>
          <span>Leverage</span>
          <input list="plan-leverages" value={leverage} onChange={(e) => setLeverage(e.target.value)} />
          <datalist id="plan-leverages">
            {LEVERAGES.map((l) => <option key={l} value={l} />)}
          </datalist>
        </label>
        <label className={styles.formField}>
          <span>Owner</span>
          <input value={owner} onChange={(e) => setOwner(e.target.value)} placeholder="e.g. victor or content-agent" />
        </label>
        <label className={`${styles.formField} ${styles.formFieldFull}`}>
          <span>Description</span>
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Concrete fix, target section, or outreach target…" />
        </label>
        <label className={`${styles.formField} ${styles.formFieldFull}`}>
          <span>Target URLs (one per line)</span>
          <textarea value={urlsText} onChange={(e) => setUrlsText(e.target.value)} placeholder="https://example.com/pricing" />
        </label>
        <label className={styles.formField}>
          <span>Keywords (comma separated)</span>
          <input value={keywordsText} onChange={(e) => setKeywordsText(e.target.value)} placeholder="pet travel carrier" />
        </label>
        <label className={styles.formField}>
          <span>Linked change IDs</span>
          <input value={changeIdsText} onChange={(e) => setChangeIdsText(e.target.value)} placeholder="chg-20261213-..." />
        </label>
        {changes.length > 0 ? (
          <label className={`${styles.formField} ${styles.formFieldFull}`}>
            <span>Quick-link shipped change</span>
            <select value="" onChange={(e) => { if (e.target.value) appendChangeId(e.target.value); }}>
              <option value="">Select a recorded SEO change to link…</option>
              {changes.slice(0, 25).map((chg) => (
                <option key={chg.id} value={chg.id}>{chg.id} · {chg.changed_at} · {chg.hypothesis.slice(0, 64)}</option>
              ))}
            </select>
          </label>
        ) : null}
        <label className={`${styles.formField} ${styles.formFieldFull}`}>
          <span>Evidence & report paths (one per line)</span>
          <textarea value={evidenceText} onChange={(e) => setEvidenceText(e.target.value)} placeholder="reports/..." />
        </label>
        <label className={`${styles.formField} ${styles.formFieldFull}`}>
          <span>Progress / status note</span>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Why status changed or what shipped…" />
        </label>
      </form>

      {item && item.evidence_refs.length > 0 ? (
        <div className={styles.drawerSection}>
          <h4>Evidence</h4>
          <div className={styles.evidenceList}>
            {item.evidence_refs.map((ref) =>
              isLocalReportPath(ref) ? (
                <button key={ref} type="button" className={styles.evidenceLink} onClick={() => onOpenFile(ref)}>
                  <FileText size={11} aria-hidden="true" /> {ref}
                </button>
              ) : (
                <a key={ref} className={styles.evidenceLink} href={ref} target="_blank" rel="noreferrer">
                  <ExternalLink size={11} aria-hidden="true" /> {ref}
                </a>
              ),
            )}
          </div>
        </div>
      ) : null}

      {item && item.history.length > 0 ? (
        <div className={styles.drawerSection}>
          <h4>Status history</h4>
          <ol className={styles.historyList}>
            {item.history.map((entry, idx) => (
              <li key={`${entry.at}-${idx}`}>
                <time>{formatDateTime(entry.at)}{entry.actor ? ` · ${entry.actor}` : ""}</time>
                <span>
                  {entry.from_status ? `${entry.from_status} → ${entry.to_status}` : `Created as ${entry.to_status}`}
                  {entry.note ? ` — ${entry.note}` : ""}
                </span>
              </li>
            ))}
          </ol>
        </div>
      ) : null}
    </Drawer>
  );
}

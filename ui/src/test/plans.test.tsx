import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../api/client", async () => {
  const actual = await vi.importActual<typeof import("../api/client")>("../api/client");
  return {
    ...actual,
    fetchPlansBoard: vi.fn(),
    createPlan: vi.fn(),
    updatePlan: vi.fn(),
    createPlanItem: vi.fn(),
    updatePlanItem: vi.fn(),
    fetchSeoChanges: vi.fn(),
  };
});

import { createPlan, fetchPlansBoard, fetchSeoChanges, updatePlan, updatePlanItem } from "../api/client";
import type { PlansBoardResponse, SeoChangesResponse } from "../api/types";
import { PlansPage } from "../features/plans/PlansPage";

const baseBoard: PlansBoardResponse = {
  ok: true,
  schema_version: "plans-board-v1",
  collection_status: "ok",
  store_path: "strategy/plans.json",
  revision: "a".repeat(64),
  updated_at: "2026-12-18T10:00:00Z",
  plans: [
    {
      id: "pln-1",
      title: "Claude AEO Plan",
      goal: "Win pet travel queries",
      goal_key: "win-pet-travel-queries",
      source_agent: "claude",
      skill: "aeo-strategy",
      status: "proposed",
      summary: "Focus on comparison guide and directory claims.",
      evidence_refs: ["reports/20261213_seo_growth-sprint-and-launch.md"],
      notes: "",
      created_at: "2026-12-18T09:00:00Z",
      updated_at: "2026-12-18T10:00:00Z",
      history: [{ at: "2026-12-18T09:00:00Z", from_status: null, to_status: "proposed", actor: "claude", note: "Created plan" }],
    },
    {
      id: "pln-2",
      title: "Gemini Technical Plan",
      goal: "Win pet travel queries",
      goal_key: "win-pet-travel-queries",
      source_agent: "gemini",
      skill: "technical-audit",
      status: "proposed",
      summary: "Prioritize schema and internal links.",
      evidence_refs: [],
      notes: "",
      created_at: "2026-12-18T09:30:00Z",
      updated_at: "2026-12-18T10:00:00Z",
    },
  ],
  items: [
    {
      id: "tsk-1",
      plan_id: "pln-1",
      plan_title: "Claude AEO Plan",
      source_agent: "claude",
      skill: "aeo-strategy",
      title: "Add comparison block to cat carrier guide",
      description: "Update intro and comparison matrix.",
      leverage: "OWN",
      status: "proposed",
      priority: "high",
      owner: "victor",
      urls: ["https://example.com/blogs/cat-carrier"],
      keywords: ["cat carrier travel"],
      change_ids: ["chg-1"],
      evidence_refs: [],
      created_at: "2026-12-18T09:00:00Z",
      updated_at: "2026-12-18T09:00:00Z",
      history: [{ at: "2026-12-18T09:00:00Z", from_status: null, to_status: "proposed", actor: "claude", note: "Created task" }],
    },
    {
      id: "tsk-2",
      plan_id: "pln-2",
      plan_title: "Gemini Technical Plan",
      source_agent: "gemini",
      skill: "technical-audit",
      title: "Add Product JSON-LD",
      description: "",
      leverage: "CORRECT",
      status: "in_progress",
      priority: "critical",
      owner: "dev",
      urls: [],
      keywords: [],
      change_ids: [],
      evidence_refs: [],
      created_at: "2026-12-18T09:30:00Z",
      updated_at: "2026-12-18T09:30:00Z",
      history: [],
    },
  ],
  linked_changes: {},
  summary: {
    plans: 2,
    active_plans: 0,
    ongoing_plans: 0,
    done_plans: 0,
    cancelled_plans: 0,
    items: 2,
    by_status: { proposed: 1, accepted: 0, in_progress: 1, blocked: 0, done: 0 },
    by_leverage: { OWN: 1, CORRECT: 1 },
  },
};

const emptyChanges: SeoChangesResponse = {
  schema_version: "seo-change-list-v1",
  collection_status: "ok",
  count: 0,
  changes: [],
};

describe("PlansPage", () => {
  beforeEach(() => {
    vi.mocked(fetchPlansBoard).mockResolvedValue(baseBoard);
    vi.mocked(fetchSeoChanges).mockResolvedValue(emptyChanges);
    vi.mocked(updatePlanItem).mockResolvedValue({ ok: true, item: { ...baseBoard.items[0], status: "accepted" }, revision: "b".repeat(64) });
    vi.mocked(updatePlan).mockResolvedValue({ ok: true, plan: { ...baseBoard.plans[0], status: "ongoing" }, revision: "b".repeat(64) });
    vi.mocked(createPlan).mockResolvedValue({ ok: true, plan: baseBoard.plans[0], items: [], revision: "b".repeat(64) });
  });

  it("renders Plans focus view by default, expands milestones on demand, filters scopes, and supports Compare and Tasks tabs", async () => {
    const openFile = vi.fn();
    render(<PlansPage projectId="shop" refreshKey={0} onOpenFile={openFile} />);

    // Default tab is Plans in Active scope, with milestones collapsed by default
    const plansRegion = await screen.findByLabelText("Strategy plans focus view");
    expect(within(plansRegion).getByText("Claude AEO Plan")).toBeTruthy();
    expect(within(plansRegion).getByText("Gemini Technical Plan")).toBeTruthy();
    expect(within(plansRegion).queryByText("Add comparison block to cat carrier guide")).toBeNull();

    // Expand milestones on Claude AEO Plan and update status inline
    const claudeCard = within(plansRegion).getByText("Claude AEO Plan").closest("article")!;
    fireEvent.click(within(claudeCard).getByRole("button", { name: /Show 1 milestone/i }));
    expect(within(claudeCard).getByText("Add comparison block to cat carrier guide")).toBeTruthy();

    const statusSelect = within(claudeCard).getByLabelText("Status for Add comparison block to cat carrier guide");
    fireEvent.change(statusSelect, { target: { value: "in_progress" } });
    await waitFor(() => {
      expect(updatePlanItem).toHaveBeenCalledWith(
        "shop",
        "tsk-1",
        expect.objectContaining({ status: "in_progress", base_revision: "a".repeat(64) }),
      );
    });

    // Inline plan status change supports revoking / cancelling a plan right from Plans view
    const planStatusSelect = within(claudeCard).getByLabelText("Plan status for Claude AEO Plan");
    fireEvent.change(planStatusSelect, { target: { value: "cancelled" } });
    await waitFor(() => {
      expect(updatePlan).toHaveBeenCalledWith(
        "shop",
        "pln-1",
        expect.objectContaining({ status: "cancelled", actor: "operator" }),
      );
    });

    // Switch to Tasks tab and filter by leverage
    fireEvent.click(screen.getByRole("tab", { name: /^Tasks/ }));
    expect(await screen.findByRole("table", { name: "Strategy tasks list" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Filter plans and tasks" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Leverage" }), { target: { value: "CORRECT" } });
    expect(screen.queryByText("Add comparison block to cat carrier guide")).toBeNull();
    expect(screen.getByText("Add Product JSON-LD")).toBeTruthy();

    // Clear filter and switch to Compare tab
    fireEvent.click(screen.getAllByRole("button", { name: "Clear all" })[0]);
    fireEvent.click(screen.getByRole("tab", { name: /^Compare/ }));
    const compareRegion = await screen.findByLabelText("Compare strategy plans");
    expect(within(compareRegion).getByText("Claude AEO Plan")).toBeTruthy();
    expect(within(compareRegion).getByText("Gemini Technical Plan")).toBeTruthy();

    // Clicking local evidence link opens it via onOpenFile
    fireEvent.click(within(compareRegion).getByRole("button", { name: /20261213_seo_growth-sprint-and-launch\.md/ }));
    expect(openFile).toHaveBeenCalledWith("reports/20261213_seo_growth-sprint-and-launch.md");

    // Accept & supersede others triggers updatePlan with supersede_siblings=true
    const acceptButtons = within(compareRegion).getAllByRole("button", { name: /Accept & supersede others/i });
    fireEvent.click(acceptButtons[0]);
    await waitFor(() => {
      expect(updatePlan).toHaveBeenCalledWith(
        "shop",
        "pln-1",
        expect.objectContaining({ status: "ongoing", supersede_siblings: true }),
      );
    });
  });

  it("filters active vs closed plans using scope pills", async () => {
    vi.mocked(fetchPlansBoard).mockResolvedValueOnce({
      ...baseBoard,
      plans: [
        ...baseBoard.plans,
        {
          id: "pln-3",
          title: "Completed Oct Launch",
          goal: "Launch site",
          goal_key: "launch-site",
          source_agent: "claude",
          skill: "topic-cluster-planning",
          status: "done",
          summary: "Finished launch plan.",
          evidence_refs: [],
          notes: "",
          created_at: "2026-10-24T12:00:00Z",
          updated_at: "2026-10-24T12:00:00Z",
        },
      ],
    });

    render(<PlansPage projectId="shop" refreshKey={0} onOpenFile={vi.fn()} />);
    const plansRegion = await screen.findByLabelText("Strategy plans focus view");
    expect(within(plansRegion).getByText("Claude AEO Plan")).toBeTruthy();
    expect(within(plansRegion).queryByText("Completed Oct Launch")).toBeNull();

    fireEvent.click(within(plansRegion).getByRole("button", { name: /^Closed \(1\)/ }));
    expect(within(plansRegion).queryByText("Claude AEO Plan")).toBeNull();
    expect(within(plansRegion).getByText("Completed Oct Launch")).toBeTruthy();

    fireEvent.click(within(plansRegion).getByRole("button", { name: /^All \(3\)/ }));
    expect(within(plansRegion).getByText("Claude AEO Plan")).toBeTruthy();
    expect(within(plansRegion).getByText("Completed Oct Launch")).toBeTruthy();
  });

  it("opens Edit & history drawer with status history and revoke reason", async () => {
    render(<PlansPage projectId="shop" refreshKey={0} onOpenFile={vi.fn()} />);
    const plansRegion = await screen.findByLabelText("Strategy plans focus view");
    const claudeCard = within(plansRegion).getByText("Claude AEO Plan").closest("article")!;
    fireEvent.click(within(claudeCard).getByRole("button", { name: "Edit & history" }));

    const dialog = await screen.findByRole("dialog", { name: "Edit plan pln-1" });
    expect(within(dialog).getByText("Plan status history")).toBeTruthy();
    expect(within(dialog).getByText("Created plan")).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText("Status"), { target: { value: "cancelled" } });
    fireEvent.change(within(dialog).getByLabelText("Status change / revoke reason"), { target: { value: "No longer relevant" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save plan" }));

    await waitFor(() => {
      expect(updatePlan).toHaveBeenCalledWith(
        "shop",
        "pln-1",
        expect.objectContaining({ status: "cancelled", actor: "operator", status_note: "No longer relevant" }),
      );
    });
  });

  it("opens New plan drawer and creates a plan", async () => {
    render(<PlansPage projectId="shop" refreshKey={0} onOpenFile={vi.fn()} />);
    await screen.findByLabelText("Strategy plans focus view");

    fireEvent.click(screen.getByRole("button", { name: "New plan" }));
    const dialog = await screen.findByRole("dialog", { name: "Create strategy plan" });
    fireEvent.change(within(dialog).getByLabelText("Plan title"), { target: { value: "New Strategy" } });
    fireEvent.change(within(dialog).getByLabelText("Goal"), { target: { value: "Increase signups" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Create plan" }));

    await waitFor(() => {
      expect(createPlan).toHaveBeenCalledWith(
        "shop",
        expect.objectContaining({ title: "New Strategy", goal: "Increase signups" }),
      );
    });
  });
});

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../api/client", async () => {
  const actual = await vi.importActual<typeof import("../api/client")>("../api/client");
  return {
    ...actual,
    fetchSeoChanges: vi.fn(),
    fetchSearchUpdates: vi.fn(),
    syncSearchUpdates: vi.fn(),
    fetchStatistics: vi.fn(),
  };
});

import { fetchSearchUpdates, fetchSeoChanges, fetchStatistics, syncSearchUpdates } from "../api/client";
import type { SearchUpdatesResponse, SeoChangesResponse, StatisticsResponse } from "../api/types";
import { StatisticsPage } from "../features/statistics/StatisticsPage";
import { TimelinePage } from "../features/timeline/TimelinePage";

const changesPayload: SeoChangesResponse = {
  schema_version: "seo-change-list-v1",
  collection_status: "ok",
  count: 1,
  changes: [
    {
      id: "chg-20261201-abc",
      changed_at: "2026-12-01",
      review_date: "2026-12-29",
      status: "shipped",
      change_type: "content",
      urls: ["https://example.com/pricing"],
      hypothesis: "Updated pricing copy",
      expected_metrics: ["clicks"],
      note: "",
      updates: [],
    },
  ],
};

const updatesPayload: SearchUpdatesResponse = {
  ok: true,
  schema_version: "search-updates-v1",
  collection_status: "ok",
  store_path: "context/search-updates.json",
  last_synced_at: "2026-12-18T10:00:00Z",
  count: 1,
  events: [
    {
      id: "google-inc-1",
      source: "google_status",
      title: "December 2026 core update",
      category: "ranking",
      started_at: "2026-12-10",
      ended_at: null,
      status: "rolling_out",
      url: "https://status.search.google.com/incidents/inc-1",
      summary: "Core ranking update rolling out.",
    },
  ],
};

const statsPayload: StatisticsResponse = {
  ok: true,
  portfolio: { collection_status: "ok", count: 10, comparability: { comparable: true } },
  coverage: { status: "ok", sources: {} },
  regimes: { count: 0, regimes: [] },
  search_updates: {
    status: "ok",
    last_synced_at: "2026-12-18T10:00:00Z",
    count: 1,
    window: { start_date: "2026-11-15", end_date: "2026-12-12" },
    overlapping: [
      {
        id: "google-inc-1",
        source: "google_status",
        title: "December 2026 core update",
        category: "ranking",
        status: "rolling_out",
        started_at: "2026-12-10",
        ended_at: null,
        overlap_days: 3,
        url: "https://status.search.google.com/incidents/inc-1",
      },
    ],
    recent: updatesPayload.events,
  },
  business: { status: "not_collected", windows: {} },
};

describe("Search & algorithm updates UI (#22)", () => {
  beforeEach(() => {
    vi.mocked(fetchSeoChanges).mockResolvedValue(changesPayload);
    vi.mocked(fetchSearchUpdates).mockResolvedValue(updatesPayload);
    vi.mocked(syncSearchUpdates).mockResolvedValue({ ...updatesPayload, synced_count: 1, total_count: 1 });
    vi.mocked(fetchStatistics).mockResolvedValue(statsPayload);
  });

  it("interleaves Google updates on Timeline, toggles them, opens detail drawer, and syncs", async () => {
    render(<TimelinePage projectId="shop" refreshKey={0} />);

    expect(await screen.findByText("December 2026 core update")).toBeTruthy();
    expect(screen.getByText("Updated pricing copy")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /December 2026 core update/ }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Core ranking update rolling out.")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Close search update" }));

    const toggle = screen.getByRole("button", { name: /Google updates/i });
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(toggle);
    expect(screen.queryByText("December 2026 core update")).toBeNull();
    expect(screen.getByText("Updated pricing copy")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Sync updates" }));
    await waitFor(() => expect(syncSearchUpdates).toHaveBeenCalledWith("shop"));
  });

  it("shows non-blocking overlapping confounder warning in Statistics", async () => {
    render(<StatisticsPage projectId="shop" refreshKey={0} refreshing={false} onRefresh={vi.fn()} onNavigatePages={vi.fn()} />);

    expect(await screen.findByText("Search & algorithm updates")).toBeTruthy();
    expect(screen.getByText("December 2026 core update")).toBeTruthy();
    expect(screen.getByText(/3d overlap/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Sync Google updates" }));
    await waitFor(() => expect(syncSearchUpdates).toHaveBeenCalledWith("shop"));
  });
});

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../api/client", async () => {
  const actual = await vi.importActual<typeof import("../api/client")>("../api/client");
  return {
    ...actual,
    fetchPageView: vi.fn(),
    fetchTechAudit: vi.fn(),
    fetchTechAuditView: vi.fn(),
  };
});

import { fetchPageView, fetchTechAudit, fetchTechAuditView } from "../api/client";
import type { PageViewResponse, TechAuditData, TechAuditViewResponse } from "../api/types";
import { PagesWorkbenchPage } from "../features/pages/PagesWorkbenchPage";

const seoFlat: PageViewResponse = {
  ok: true,
  dataset: "pages",
  columns: [
    { id: "title", label: "Page", default: true },
    { id: "url", label: "URL", default: true },
    { id: "clicks", label: "Clicks", default: true },
    { id: "impressions", label: "Impressions", default: true },
  ],
  rows: [
    { row_key: "https://example.com/pricing", title: "Pricing", url: "https://example.com/pricing", clicks: 10, impressions: 200 },
    { row_key: "https://example.com/fr/pricing", title: "Fr Pricing", url: "https://example.com/fr/pricing", clicks: 2, impressions: 50 },
    { row_key: "https://example.com/es/pricing", title: "Es Pricing", url: "https://example.com/es/pricing", clicks: null, impressions: null },
  ],
  pagination: { offset: 0, limit: 50, total: 3 },
  summary: { groups: { now: 1 }, pages: 3, query_conflicts: 0 },
  sources: { portfolio: { status: "ok" } },
};

const seoGrouped: PageViewResponse = {
  ...seoFlat,
  rows: [
    {
      row_key: "https://example.com/pricing",
      title: "Pricing",
      url: "https://example.com/pricing",
      clicks: 10,
      impressions: 200,
      locale_totals: { locale_count: 1, clicks: 12, impressions: 250, ctr: 0.048, position: 5.0 },
      locale_children: [
        {
          row_key: "https://example.com/fr/pricing",
          title: "Fr Pricing",
          url: "https://example.com/fr/pricing",
          locale: "fr",
          clicks: 2,
          impressions: 50,
        },
      ],
    },
  ],
  pagination: { offset: 0, limit: 50, total: 1 },
};

const crawlMeta: TechAuditData = {
  status: "ready",
  snapshot: { run_id: "run-1", generated_at: "2026-12-18T00:00:00Z" },
  run: null,
  schedule: { enabled: false },
  last_recrawl: null,
  summary: { crawled_pages: 3, pages: 3, issues: 0, four_oh_four: 0, successful_pages: 3 },
  pages: [],
  pagination: { offset: 0, limit: 50, total: 3 },
  history: [],
};

const crawlView: TechAuditViewResponse = {
  ok: true,
  dataset: "pages",
  snapshot: { run_id: "run-1", generated_at: "2026-12-18T00:00:00Z" },
  columns: [
    { id: "url", label: "URL", default: true },
    { id: "status_code", label: "HTTP", default: true },
  ],
  rows: [
    {
      row_key: "https://example.com/pricing",
      url: "https://example.com/pricing",
      status_code: 200,
      locale_children: [{ row_key: "https://example.com/fr/pricing", url: "https://example.com/fr/pricing", status_code: 200, locale: "fr" }],
      locale_totals: { locale_count: 1, gsc_clicks: 12, gsc_impressions: 250 },
    },
  ],
  pagination: { offset: 0, limit: 50, total: 1 },
};

describe("Pages multi-language grouping toggle", () => {
  beforeEach(() => {
    window.localStorage.removeItem("seo-workbench:pages-group-locales");
    vi.mocked(fetchPageView).mockImplementation(async (_id, params) => {
      if (params.dataset === "actions") return { ...seoFlat, dataset: "actions", rows: [] };
      return params.group_locales ? seoGrouped : seoFlat;
    });
    vi.mocked(fetchTechAudit).mockResolvedValue(crawlMeta);
    vi.mocked(fetchTechAuditView).mockResolvedValue(crawlView);
  });

  it("toggles grouped mode, persists across lenses, renders indented children, and collapses/expands", async () => {
    const { rerender } = render(
      <PagesWorkbenchPage projectId="shop" refreshKey={0} refreshing={false} section="inventory" inventoryLens="seo" onRefresh={vi.fn()} onUpdated={vi.fn()} />,
    );

    expect(await screen.findByText("Es Pricing")).toBeTruthy();
    const toggle = screen.getByRole("button", { name: /Group languages/i });
    expect(toggle.getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(toggle);

    await waitFor(() => {
      expect(fetchPageView).toHaveBeenCalledWith("shop", expect.objectContaining({ dataset: "pages", group_locales: true }));
    });
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    expect(window.localStorage.getItem("seo-workbench:pages-group-locales")).toBe("true");

    // Empty /es/pricing is omitted; /fr/pricing is indented under EN Pricing with FR badge & combined Σ 250.
    expect(screen.queryByText("Es Pricing")).toBeNull();
    expect(screen.getByText("Fr Pricing")).toBeTruthy();
    expect(screen.getByText("FR")).toBeTruthy();
    expect(screen.getByText("Σ 250")).toBeTruthy();
    expect(screen.getByText("Σ 12")).toBeTruthy();

    // Collapse hides child row; expand restores it.
    fireEvent.click(screen.getByRole("button", { name: /Collapse 1 localized pages/i }));
    expect(screen.queryByText("Fr Pricing")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Expand 1 localized pages/i }));
    expect(screen.getByText("Fr Pricing")).toBeTruthy();

    // Switching to Crawl lens keeps Group languages persisted and passes group_locales=true.
    rerender(
      <PagesWorkbenchPage projectId="shop" refreshKey={0} refreshing={false} section="inventory" inventoryLens="crawl" onRefresh={vi.fn()} onUpdated={vi.fn()} />,
    );
    await waitFor(() => {
      expect(fetchTechAuditView).toHaveBeenCalledWith("shop", expect.objectContaining({ dataset: "pages", group_locales: true }));
    });
    const tabs = screen.getByRole("tablist", { name: "Inventory lens" });
    expect(within(tabs).getByRole("tab", { name: /^Crawl/ }).getAttribute("aria-selected")).toBe("true");

    // Toggling off restores flat view.
    fireEvent.click(screen.getByRole("button", { name: /Group languages/i }));
    rerender(
      <PagesWorkbenchPage projectId="shop" refreshKey={0} refreshing={false} section="inventory" inventoryLens="seo" onRefresh={vi.fn()} onUpdated={vi.fn()} />,
    );
    expect(await screen.findByText("Es Pricing")).toBeTruthy();
  });
});

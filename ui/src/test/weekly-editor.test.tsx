import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../api/client", () => ({
  ApiError: class ApiError extends Error {
    status: number;
    constructor(status: number, message: string) {
      super(message);
      this.status = status;
    }
  },
  fetchMarkdown: vi.fn(),
  saveMarkdown: vi.fn(),
}));

import { ApiError, fetchMarkdown, saveMarkdown } from "../api/client";
import type { SubReportSummary, WeeklyReportSummary } from "../api/types";
import { WeeklyEditor } from "../features/reports/WeeklyEditor";

const WEEK: WeeklyReportSummary = {
  path: "reports/2026_week_49_work_done.md",
  year: 2026,
  week: 49,
  name: "2026_week_49_work_done.md",
  title: "Hexcal 周报 · 2026 Week 49",
  start: "11-30",
  end: "12-06",
  modified_at: "2026-12-02T00:00:00Z",
  size: 1200,
  checked: 1,
  total: 2,
  carry_over: 1,
  inherited_from: [],
  follow_ups: [{ date: "2026-12-14", text: "11-11 批 13 篇评价", title: "11-11 批 13 篇评价", detail: "后续：12-14 复核" }],
  linked_reports: ["reports/20261130_ops_week49-data-refresh.md"],
  starred: false,
};

const SUB_REPORTS: SubReportSummary[] = [
  {
    path: "reports/20261130_ops_week49-data-refresh.md",
    date: "20261130",
    category: "ops",
    topic: "week49-data-refresh",
    title: "Week 49 数据刷新与任务编排",
    modified_at: "2026-11-30T00:00:00Z",
    size: 500,
    starred: false,
  },
];

const INITIAL_MD = `# Hexcal 周报 · 2026 Week 49（11-30 → 12-06）

## 速览

- [x] **已完成任务**
    - [x] 已完成子项
- [ ] **待办任务**

## 实质工作

### 1. 数据刷新（11-30）

- 详情：[Week 49 数据刷新](20261130_ops_week49-data-refresh.md)

## 遗留工作

- [ ] **11-11 批 13 篇评价**：等待窗口；后续：12-14 复核

## 其他

- 备注信息
`;

describe("WeeklyEditor", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchMarkdown).mockResolvedValue({
      path: WEEK.path,
      content: INITIAL_MD,
      revision: "rev-1",
      modified_at: "2026-12-02T00:00:00Z",
      starred: false,
    });
    vi.mocked(saveMarkdown).mockImplementation(async (_proj, _path, content, rev) => ({
      path: WEEK.path,
      revision: rev === "rev-1" ? "rev-2" : "rev-3",
      modified_at: "2026-12-02T00:01:00Z",
      size: content.length,
    }));
  });

  it("renders structured sections, toggles tasks sequentially with updated revisions, and opens sub-reports", async () => {
    const onOpenFile = vi.fn();
    render(
      <WeeklyEditor
        projectId="hexcal"
        week={WEEK}
        subReports={SUB_REPORTS}
        starred={false}
        onToggleStar={vi.fn().mockResolvedValue(undefined)}
        onOpenFile={onOpenFile}
        onViewAllSubReports={vi.fn()}
      />,
    );

    expect(await screen.findByText("待办任务")).toBeTruthy();
    // Mode switcher was removed; raw Markdown opens via icon button
    expect(screen.queryByRole("button", { name: "Structured" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Split" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Open raw Markdown" }));
    expect(onOpenFile).toHaveBeenCalledWith(WEEK.path);

    // Sticky section nav tracks active pill on click
    const workNav = screen.getByRole("button", { name: /实质工作/ });
    fireEvent.click(workNav);
    expect(workNav.getAttribute("data-active")).toBe("true");

    // Completed task subtasks are collapsed by default
    expect(screen.queryByText("已完成子项")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /1 项子要点/ }));
    expect(screen.getByText("已完成子项")).toBeTruthy();

    // Toggle task and add a new task sequentially
    fireEvent.click(screen.getByRole("checkbox", { name: /Toggle task: \*\*待办任务\*\*/ }));
    await waitFor(() =>
      expect(saveMarkdown).toHaveBeenCalledWith(
        "hexcal",
        WEEK.path,
        expect.stringContaining("- [x] **待办任务**"),
        "rev-1",
      ),
    );

    // Inline task editing uses a multi-line textarea and Meta+Enter commits
    const editButtons = screen.getAllByRole("button", { name: "Edit task" });
    fireEvent.click(editButtons[editButtons.length - 1]);
    const editTextarea = screen.getByRole("textbox", { name: "Edit task text" });
    expect(editTextarea.tagName).toBe("TEXTAREA");
    fireEvent.change(editTextarea, { target: { value: "**待办任务（已更新）**" } });
    fireEvent.keyDown(editTextarea, { key: "Enter", metaKey: true });
    await waitFor(() =>
      expect(saveMarkdown).toHaveBeenCalledWith(
        "hexcal",
        WEEK.path,
        expect.stringContaining("- [x] **待办任务（已更新）**"),
        "rev-2",
      ),
    );

    fireEvent.change(screen.getByRole("textbox", { name: "Add overview task" }), { target: { value: "新增检查项" } });
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Add overview task" }), { key: "Enter" });
    await waitFor(() =>
      expect(saveMarkdown).toHaveBeenLastCalledWith(
        "hexcal",
        WEEK.path,
        expect.stringContaining("- [ ] 新增检查项"),
        "rev-3",
      ),
    );

    // Click linked sub-report pill opens popup
    fireEvent.click(screen.getAllByRole("button", { name: /Week 49 数据刷新与任务编排/ })[0]);
    expect(onOpenFile).toHaveBeenCalledWith("reports/20261130_ops_week49-data-refresh.md");
  });

  it("edits a substantive work card, removes a carry-over item, and handles 409 conflict", async () => {
    render(
      <WeeklyEditor
        projectId="hexcal"
        week={WEEK}
        subReports={SUB_REPORTS}
        starred={false}
        onToggleStar={vi.fn().mockResolvedValue(undefined)}
        onOpenFile={vi.fn()}
        onViewAllSubReports={vi.fn()}
      />,
    );

    await screen.findByText("数据刷新");
    fireEvent.click(screen.getByRole("button", { name: "Edit work section 数据刷新" }));
    fireEvent.click(screen.getByRole("button", { name: "Save section" }));
    await waitFor(() => expect(saveMarkdown).toHaveBeenCalled());

    vi.mocked(saveMarkdown).mockRejectedValueOnce(new ApiError(409, "conflict", null));
    vi.mocked(fetchMarkdown).mockResolvedValueOnce({
      path: WEEK.path,
      content: `${INITIAL_MD}\n- disk change\n`,
      revision: "rev-disk",
      modified_at: "2026-12-02T00:02:00Z",
      starred: false,
    });
    fireEvent.click(screen.getByRole("button", { name: "移出遗留" }));
    expect(await screen.findByText("This file changed outside the editor.")).toBeTruthy();
  });
});

import { describe, expect, it } from "vitest";

import { resolveLocalMarkdownLink } from "../features/editor/markdownLinks";
import {
  addCarryOverEntry,
  addOverviewTask,
  addWorkEntry,
  deleteOverviewTask,
  parseWeeklyMarkdown,
  removeCarryOverEntry,
  toggleOverviewTask,
  updateCarryOverEntry,
  updateOtherSection,
  updateOverviewTaskText,
  updateWorkEntry,
} from "../features/reports/weeklyMarkdown";

const SAMPLE_WEEKLY = `# Hexcal 周报 · 2026 Week 49（11-30 → 12-06）

## 速览

> 说明文字保留不动。

- [x] **本周数据刷新（11-30）**：三源独立采集完成
    - [x] GSC finalized 11-26
    - [ ] 待核查明细
- [ ] **周五收口（12-04）**：更新速览与遗留工作

## 实质工作

### 1. 三源数据刷新与任务编排（11-30）

- 执行统计采集并落盘
- 详情：[Week 49 数据刷新](20261130_ops_week49-data-refresh.md)

### 2. PR #122 与集合页上线（12-02）

- 完成 \`/collections/monitor-stand\` 写入

## 遗留工作

- [ ] **P0.3 基线采样**：打开 [工作台](../content/drafts/p03.html) 完成采样；后续：12-10 完成归档
- [ ] **11-11 批 13 篇 28 天评价**：后窗尚未结束；后续：12-14 复核

## 其他

- 上期：[Week 48 周报](2026_week_48_work_done.md)
`;

describe("weeklyMarkdown lossless parser and mutators", () => {
  it("parses overview tree, work entries, carry-over fields, other, and linked sub-reports", () => {
    const parsed = parseWeeklyMarkdown(SAMPLE_WEEKLY);
    expect(parsed.overviewStats).toEqual({ checked: 1, total: 2, subtaskCount: 2 });
    expect(parsed.overview[0].children).toHaveLength(2);
    expect(parsed.workEntries).toHaveLength(2);
    expect(parsed.workEntries[0]).toMatchObject({
      number: "1",
      title: "三源数据刷新与任务编排",
      date: "11-30",
      linkedSubReports: ["reports/20261130_ops_week49-data-refresh.md"],
    });
    expect(parsed.carryOver[0]).toMatchObject({
      title: "P0.3 基线采样",
      reason: "打开 [工作台](../content/drafts/p03.html) 完成采样",
      followUpDate: "12-10",
      followUpAction: "完成归档",
    });
    expect(parsed.otherSection?.bodyMarkdown).toBe("- 上期：[Week 48 周报](2026_week_48_work_done.md)");
  });

  it("toggles, edits, adds, and deletes overview tasks without corrupting surrounding lines", () => {
    const parsed = parseWeeklyMarkdown(SAMPLE_WEEKLY);
    const secondLine = parsed.overview[1].lineIndex;

    const toggled = toggleOverviewTask(SAMPLE_WEEKLY, secondLine);
    expect(toggled).toContain("- [x] **周五收口（12-04）**：更新速览与遗留工作");
    expect(toggled).toContain("> 说明文字保留不动。");
    expect(toggled).toContain("## 实质工作");

    const edited = updateOverviewTaskText(toggled, secondLine, "已完成周五收口");
    expect(edited).toContain("- [x] 已完成周五收口");

    const withSubtask = addOverviewTask(edited, "新增子项", parsed.overview[0].lineIndex);
    expect(withSubtask).toContain("    - [ ] 待核查明细\n    - [ ] 新增子项\n");

    const withTop = addOverviewTask(withSubtask, "新顶层任务");
    expect(withTop).toContain("- [ ] 新顶层任务\n\n## 实质工作");

    const afterDelete = deleteOverviewTask(withTop, parsed.overview[0].lineIndex);
    expect(afterDelete).not.toContain("GSC finalized 11-26");
    expect(afterDelete).toContain("- [x] 已完成周五收口");
  });

  it("updates and adds work entries, carry-over items, and other section surgically", () => {
    const parsed = parseWeeklyMarkdown(SAMPLE_WEEKLY);
    const updatedWork = updateWorkEntry(SAMPLE_WEEKLY, parsed.workEntries[0], {
      title: "三源刷新（已校对）",
      date: "12-01",
      bodyMarkdown: "- 已更新要点",
    });
    expect(updatedWork).toContain("### 1. 三源刷新（已校对）（12-01）\n\n- 已更新要点");
    expect(updatedWork).toContain("### 2. PR #122 与集合页上线（12-02）");

    const addedWork = addWorkEntry(updatedWork, {
      title: "补充实验",
      date: "12-03",
      bodyMarkdown: "- 实验要点",
    });
    expect(addedWork).toContain("### 3. 补充实验（12-03）\n\n- 实验要点");

    const p2 = parseWeeklyMarkdown(addedWork);
    const updatedCarry = updateCarryOverEntry(addedWork, p2.carryOver[0].lineIndex, {
      title: "P0.3 基线采样",
      reason: "等待导出 CSV",
      followUpDate: "2026-12-12",
      followUpAction: "复核结果",
    });
    expect(updatedCarry).toContain("- [ ] **P0.3 基线采样**：等待导出 CSV；后续：2026-12-12 复核结果");

    const addedCarry = addCarryOverEntry(updatedCarry, {
      title: "新遗留项",
      reason: "等待外部审批",
      followUpDate: "2026-12-20",
      followUpAction: "确认",
    });
    expect(addedCarry).toContain("- [ ] **新遗留项**：等待外部审批；后续：2026-12-20 确认");

    const p3 = parseWeeklyMarkdown(addedCarry);
    const removedCarry = removeCarryOverEntry(addedCarry, p3.carryOver[1].lineIndex);
    expect(removedCarry).not.toContain("11-11 批 13 篇 28 天评价");

    const updatedOther = updateOtherSection(removedCarry, "- 新增备注");
    expect(updatedOther).toContain("## 其他\n\n- 新增备注\n");
  });

  it("resolves local workbench markdown links and ignores external urls", () => {
    expect(resolveLocalMarkdownLink("20261130_ops_week49-data-refresh.md", "reports/2026_week_49_work_done.md")).toBe(
      "reports/20261130_ops_week49-data-refresh.md",
    );
    expect(resolveLocalMarkdownLink("../strategy/geo-aeo-plan.md", "reports/2026_week_49_work_done.md")).toBe(
      "strategy/geo-aeo-plan.md",
    );
    expect(resolveLocalMarkdownLink("https://github.com/hexcal/pull/122", "reports/2026_week_49_work_done.md")).toBeNull();
    expect(resolveLocalMarkdownLink("../content/drafts/p03.html", "reports/2026_week_49_work_done.md")).toBeNull();
  });
});

import { readFileSync } from "node:fs";
import path from "node:path";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/api/client", async () => {
  const actual = await vi.importActual<typeof import("@/api/client")>("@/api/client");
  return {
    ...actual,
    fetchMarkdown: vi.fn(),
  };
});

vi.mock("mermaid", () => ({
  default: {
    initialize: vi.fn(),
    render: vi.fn(),
  },
}));

import mermaid from "mermaid";
import { fetchMarkdown } from "@/api/client";
import MarkdownOverlay from "@/features/editor/MarkdownOverlay";
import { MarkdownPreview } from "@/features/editor/MarkdownPreview";

describe("HTML-first report viewer & Markdown compatibility", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders full-viewport HTML report in sandboxed iframe without allow-same-origin and bridges local report links", async () => {
    vi.mocked(fetchMarkdown).mockResolvedValueOnce({
      path: "reports/20261216_outcome_nov-sheet.html",
      content: "<!DOCTYPE html><html><head><title>Fallback</title></head><body><h1>November Articles Sheet</h1><p>Body</p></body></html>",
      revision: "rev-1",
      modified_at: "2026-12-16T00:00:00Z",
      starred: false,
    });

    const onOpenFile = vi.fn();
    const { container } = render(
      <MarkdownOverlay
        projectId="hexcal"
        path="reports/20261216_outcome_nov-sheet.html"
        onClose={vi.fn()}
        onOpenFile={onOpenFile}
      />,
    );

    expect(await screen.findByText("reports/20261216_outcome_nov-sheet.html")).toBeTruthy();
    const frame = container.querySelector('iframe[title="November Articles Sheet"]') as HTMLIFrameElement;
    expect(frame).toBeTruthy();
    expect(frame.tagName).toBe("IFRAME");
    expect(frame.parentElement?.className).toContain("editorGridPreview");
    expect(frame.parentElement?.className).not.toMatch(/\bpreview\b/);
    expect(frame.getAttribute("sandbox")).toBe("allow-scripts allow-popups allow-downloads");
    expect(frame.getAttribute("sandbox")).not.toContain("allow-same-origin");

    const srcDoc = frame.getAttribute("srcdoc") || "";
    expect(srcDoc).toContain("Content-Security-Policy");
    expect(srcDoc).toContain("--primary: #245fce");
    expect(srcDoc).toContain("--md-font-size: 14px");
    expect(srcDoc).toContain("November Articles Sheet");

    // Toolbar shows readable H1 title above file path
    expect(screen.getByText("November Articles Sheet")).toBeTruthy();
    expect(screen.getByText("reports/20261216_outcome_nov-sheet.html")).toBeTruthy();

    // Font size control updates injected token
    fireEvent.click(screen.getByRole("button", { name: "Larger preview" }));
    expect(frame.getAttribute("srcdoc")).toContain("--md-font-size: 15px");

    // Bridge local report link messages from iframe script
    const idMatch = /var id = ("[^"]+")/.exec(srcDoc);
    expect(idMatch).toBeTruthy();
    const instanceId = JSON.parse(idMatch![1]) as string;
    window.dispatchEvent(
      new MessageEvent("message", {
        data: { type: "seo-workbench-report-link", id: instanceId, href: "./20261130_outcome_due-changes-acceptance.md" },
      }),
    );
    expect(onOpenFile).toHaveBeenCalledWith("reports/20261130_outcome_due-changes-acceptance.md");
  });

  it("renders legacy Markdown reports in the same overlay with extracted header title and horizontal table scroll", async () => {
    const md = "# Legacy Acceptance Report\n\n| Col A | Col B |\n| --- | --- |\n| 1 | 2 |\n";
    const { container } = render(<MarkdownPreview content={md} />);
    const table = container.querySelector("table");
    expect(table).toBeTruthy();
    expect(table?.parentElement?.className).toContain("tableScroll");

    vi.mocked(fetchMarkdown).mockResolvedValueOnce({
      path: "reports/20261130_outcome_due-changes-acceptance.md",
      content: md,
      revision: "rev-2",
      modified_at: "2026-11-30T00:00:00Z",
      starred: true,
    });

    render(
      <MarkdownOverlay
        projectId="hexcal"
        path="reports/20261130_outcome_due-changes-acceptance.md"
        onClose={vi.fn()}
      />,
    );

    await waitFor(() => expect(screen.getByText("reports/20261130_outcome_due-changes-acceptance.md")).toBeTruthy());
    expect(screen.getAllByText("Legacy Acceptance Report").length).toBeGreaterThanOrEqual(2);
  });

  it("renders declarative SVG charts and strict mermaid diagrams inside MarkdownPreview with fallback", async () => {
    vi.mocked(mermaid.render).mockResolvedValueOnce({
      svg: '<svg data-testid="mermaid-svg"><text>Flow OK</text></svg>',
      diagramType: "flowchart",
    } as never);

    const md = [
      "```chart",
      JSON.stringify({
        type: "grouped-bar",
        title: "Batch Clicks",
        xKey: "batch",
        series: [
          { key: "pre", label: "Pre" },
          { key: "post", label: "Post" },
        ],
        data: [
          { batch: "11-11", pre: 21, post: 216 },
          { batch: "11-27", pre: 3, post: 54 },
        ],
      }),
      "```",
      "",
      "```chart",
      "{bad",
      "```",
      "",
      "```mermaid",
      "flowchart LR\n  A[Draft] --> B[Live]",
      "```",
    ].join("\n");

    const { container } = render(<MarkdownPreview content={md} />);

    expect(screen.getByRole("img", { name: "Batch Clicks" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "chart block fallback" })).toBeTruthy();
    const focusables = container.querySelectorAll("g[tabindex='0']");
    fireEvent.mouseEnter(focusables[0]);
    expect(screen.getByText("11-11: Pre 21 · Post 216")).toBeTruthy();

    await waitFor(() => expect(screen.getByText("Flow OK")).toBeTruthy());
    expect(mermaid.initialize).toHaveBeenCalledWith(expect.objectContaining({ securityLevel: "strict", startOnLoad: false }));

    vi.mocked(mermaid.render).mockRejectedValueOnce(new Error("Parse error on line 1"));
    render(<MarkdownPreview content={"```mermaid\nbad syntax\n```"} />);
    await waitFor(() => expect(screen.getByRole("region", { name: "mermaid block fallback" })).toBeTruthy());
    expect(screen.getByText("Parse error on line 1")).toBeTruthy();
  });

  it("keeps Sub-reports list and outcome-sheet template full-width without legacy caps", () => {
    const subReportCss = readFileSync(path.resolve(__dirname, "../features/reports/SubReportLibrary.module.css"), "utf8");
    const outcomeTemplate = readFileSync(path.resolve(__dirname, "../../../templates/reports/outcome-sheet.html"), "utf8");

    expect(subReportCss).not.toContain("max-width: 1040px");
    expect(subReportCss).toMatch(/\.groups\s*\{[^}]*width:\s*100%/);
    expect(outcomeTemplate).not.toContain("max-width: 82ch");
    expect(outcomeTemplate).not.toContain("max-width: 780px");
  });
});

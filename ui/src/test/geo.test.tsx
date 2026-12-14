import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import * as client from "../api/client";
import type { GeoSheetView } from "../api/types";
import { AppShell } from "../components/AppShell";
import { GeoWorkbenchPage } from "../features/geo/GeoWorkbenchPage";

vi.mock("../api/client", () => ({
  fetchGeoSheet: vi.fn(),
  createGeoEngine: vi.fn(),
  createGeoQuestion: vi.fn(),
  deleteGeoEngine: vi.fn(),
  deleteGeoObservation: vi.fn(),
  deleteGeoQuestion: vi.fn(),
  reorderGeoQuestions: vi.fn(),
  saveGeoGrounding: vi.fn(),
  saveGeoObservation: vi.fn(),
  updateGeoEngine: vi.fn(),
  updateGeoQuestion: vi.fn(),
}));

const revision = "a".repeat(64);

const sheet: GeoSheetView = {
  ok: true,
  schema_version: "geo-sheet-v1",
  collection_status: "ok",
  store_path: "strategy/geo-questions.json",
  grounding_path: "docs/reference/geo-question-sheet.md",
  grounding: {
    brand: "Neational",
    site: "https://neational.com",
    market: "US English",
    audience: "Pet owners",
    aliases: [],
    disambiguation: [],
    notes: "",
  },
  engines: [
    { id: "chatgpt", label: "ChatGPT", url: "https://chatgpt.com/", anonymous_default: true, note: "" },
    { id: "claude", label: "Claude", url: "https://claude.ai/", anonymous_default: true, note: "" },
  ],
  questions: [
    { id: "q-1", text: "best calming chews for dogs", family: "Category", branded: false, note: "" },
    { id: "q-2", text: "is Neational good for senior dogs", family: "", branded: true, note: "" },
  ],
  observations: [
    {
      id: "o-1",
      question_id: "q-1",
      engine_id: "chatgpt",
      status: "answered",
      answer: "Look for vet-formulated chews with L-theanine and confirm dosing with your vet.",
      citations: ["https://example.org/chews"],
      signals: { mentioned: true, recommended: false, cited: null },
      capture: { anonymous: true, logged_out: true, session: "incognito desktop", note: "" },
      captured_at: "2026-12-14T09:00:00+00:00",
      note: "",
    },
  ],
  cells: [
    {
      question_id: "q-1",
      engine_id: "chatgpt",
      status: "answered",
      observation: {
        id: "o-1",
        question_id: "q-1",
        engine_id: "chatgpt",
        status: "answered",
        answer: "Look for vet-formulated chews with L-theanine and confirm dosing with your vet.",
        citations: ["https://example.org/chews"],
        signals: { mentioned: true, recommended: false, cited: null },
        capture: { anonymous: true, logged_out: true, session: "incognito desktop", note: "" },
        captured_at: "2026-12-14T09:00:00+00:00",
        note: "",
      },
    },
    { question_id: "q-1", engine_id: "claude", status: "not_observed", observation: null },
    { question_id: "q-2", engine_id: "chatgpt", status: "not_observed", observation: null },
    { question_id: "q-2", engine_id: "claude", status: "not_observed", observation: null },
  ],
  summary: {
    questions: 2,
    engines: 2,
    cells: 4,
    observed_cells: 1,
    not_observed_cells: 3,
    answered_cells: 1,
    no_answer_cells: 0,
    blocked_cells: 0,
    coverage: 0.25,
  },
  revision,
};

describe("GEO question sheet workbench", () => {
  beforeEach(() => {
    vi.mocked(client.fetchGeoSheet).mockResolvedValue(sheet);
    vi.mocked(client.saveGeoObservation).mockResolvedValue(sheet);
    vi.mocked(client.createGeoQuestion).mockResolvedValue(sheet);
    vi.mocked(client.updateGeoQuestion).mockResolvedValue(sheet);
    vi.mocked(client.reorderGeoQuestions).mockResolvedValue(sheet);
    vi.mocked(client.createGeoEngine).mockResolvedValue(sheet);
    vi.mocked(client.updateGeoEngine).mockResolvedValue(sheet);
    vi.mocked(client.saveGeoGrounding).mockResolvedValue(sheet);
  });

  it("renders questions as rows, AI targets as columns, and captures a cell answer", async () => {
    render(<GeoWorkbenchPage projectId="neational" refreshKey={0} section="sheet" />);

    await screen.findByText("best calming chews for dogs");
    expect(screen.getByRole("columnheader", { name: /ChatGPT/ })).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: /Claude/ })).toBeTruthy();
    expect(screen.getByText((_content, node) => node?.tagName === "SPAN" && node.textContent === "1/4 cells observed")).toBeTruthy();

    const observedCell = screen.getByRole("button", { name: "best calming chews for dogs — ChatGPT: Answered" });
    expect(within(observedCell).getByText(/vet-formulated chews/)).toBeTruthy();
    expect(within(observedCell).getByTitle("Brand mentioned: yes")).toBeTruthy();
    expect(within(observedCell).getByText("1 cited")).toBeTruthy();
    expect(screen.getByRole("button", { name: "best calming chews for dogs — Claude: Not observed" })).toBeTruthy();

    fireEvent.click(observedCell);
    const answerField = await screen.findByLabelText("Answer text");
    expect((answerField as HTMLTextAreaElement).value).toContain("vet-formulated chews");
    expect((screen.getByLabelText("Anonymous mode") as HTMLInputElement).checked).toBe(true);
    fireEvent.change(answerField, { target: { value: "Updated pasted answer." } });
    fireEvent.change(screen.getByLabelText("Recommended"), { target: { value: "yes" } });
    fireEvent.click(screen.getByRole("button", { name: "Save capture" }));

    await waitFor(() => expect(client.saveGeoObservation).toHaveBeenCalledWith(
      "neational",
      expect.objectContaining({
        question_id: "q-1",
        engine_id: "chatgpt",
        answer: "Updated pasted answer.",
        status: "answered",
        citations: ["https://example.org/chews"],
        signals: { mentioned: true, recommended: true, cited: null },
        capture: expect.objectContaining({ anonymous: true, logged_out: true, session: "incognito desktop" }),
      }),
      revision,
    ));
    await waitFor(() => expect(screen.queryByLabelText("Answer text")).toBeNull());
  });

  it("supports basic question, target, and grounding editing", async () => {
    render(<GeoWorkbenchPage projectId="neational" refreshKey={0} section="sheet" />);
    await screen.findByText("best calming chews for dogs");

    fireEvent.click(screen.getByRole("button", { name: "Question" }));
    fireEvent.change(await screen.findByLabelText("Question text"), { target: { value: "what are the best calming chews" } });
    fireEvent.change(screen.getByLabelText("Question family"), { target: { value: "Category" } });
    fireEvent.click(screen.getByRole("button", { name: "Add question" }));
    await waitFor(() => expect(client.createGeoQuestion).toHaveBeenCalledWith(
      "neational",
      { text: "what are the best calming chews", family: "Category", branded: false, note: "" },
      revision,
    ));
    await waitFor(() => expect(screen.queryByLabelText("Question text")).toBeNull());

    const firstRow = screen.getByText("best calming chews for dogs").closest("tr")!;
    fireEvent.click(within(firstRow).getByRole("button", { name: "Move question down" }));
    await waitFor(() => expect(client.reorderGeoQuestions).toHaveBeenCalledWith("neational", ["q-2", "q-1"], revision));

    fireEvent.click(screen.getByRole("button", { name: "AI targets" }));
    fireEvent.change(await screen.findByLabelText("New AI target"), { target: { value: "Grok" } });
    fireEvent.change(screen.getByLabelText("New AI target URL"), { target: { value: "https://grok.com/" } });
    fireEvent.click(screen.getByRole("button", { name: "Add target" }));
    await waitFor(() => expect(client.createGeoEngine).toHaveBeenCalledWith(
      "neational",
      { label: "Grok", url: "https://grok.com/" },
      revision,
    ));
  });

  it("edits grounding and removes a question after confirmation", async () => {
    render(<GeoWorkbenchPage projectId="neational" refreshKey={0} section="sheet" />);
    await screen.findByText("best calming chews for dogs");

    fireEvent.click(screen.getByRole("button", { name: "Grounding" }));
    fireEvent.change(await screen.findByLabelText("Grounding market"), { target: { value: "US English" } });
    fireEvent.change(screen.getByLabelText("Grounding aliases"), { target: { value: "Neational\nNeational Pets" } });
    fireEvent.click(screen.getByRole("button", { name: "Save grounding" }));
    await waitFor(() => expect(client.saveGeoGrounding).toHaveBeenCalledWith(
      "neational",
      expect.objectContaining({ market: "US English", aliases: ["Neational", "Neational Pets"], brand: "Neational" }),
      revision,
    ));
    await waitFor(() => expect(screen.queryByLabelText("Grounding market")).toBeNull());

    const editRow = screen.getByText("best calming chews for dogs").closest("tr")!;
    fireEvent.click(within(editRow).getByRole("button", { name: "Edit question" }));
    fireEvent.click(await screen.findByRole("button", { name: "Remove question" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm remove question" }));
    await waitFor(() => expect(client.deleteGeoQuestion).toHaveBeenCalledWith("neational", "q-1", revision));
  });

  it("walks pending cells in Gather mode, copies the question, and filters the queue", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<GeoWorkbenchPage projectId="neational" refreshKey={0} section="gather" />);

    await screen.findByText("Gather answers");
    const queue = screen.getByLabelText("Capture queue");
    expect(within(queue).getAllByRole("button")).toHaveLength(3);
    expect(within(queue).queryByText("Answered")).toBeNull();
    expect(within(queue).getAllByText("pending")).toHaveLength(3);

    fireEvent.click(screen.getByRole("button", { name: /Copy question/ }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("best calming chews for dogs"));

    fireEvent.change(screen.getByLabelText("Answer text"), { target: { value: "Pasted Claude answer." } });
    fireEvent.click(screen.getByRole("button", { name: "Save capture" }));
    await waitFor(() => expect(client.saveGeoObservation).toHaveBeenCalledWith(
      "neational",
      expect.objectContaining({ question_id: "q-1", engine_id: "claude", answer: "Pasted Claude answer." }),
      revision,
    ));

    fireEvent.change(screen.getByLabelText("Cell filter"), { target: { value: "all" } });
    expect(within(queue).getAllByRole("button")).toHaveLength(4);

    fireEvent.change(screen.getByLabelText("Engine filter"), { target: { value: "claude" } });
    expect(within(queue).getAllByRole("button")).toHaveLength(2);

    fireEvent.click(within(queue).getByRole("button", { name: /is Neational good for senior dogs/ }));
    expect(screen.getByRole("heading", { name: "is Neational good for senior dogs" })).toBeTruthy();
  });
});

describe("GEO navigation", () => {
  it("renders GEO sidebar sections for Sheet and Gather", () => {
    const onSection = vi.fn();
    const navigate = vi.fn();
    render(
      <AppShell
        projects={[{ id: "neational", path: "projects/neational", name: "Neational", url: "https://neational.com", type: "general", selectable: true, valid_state: true }]}
        selectedProject="neational"
        activeView="geo"
        activeGeoSection="sheet"
        onGeoSectionChange={onSection}
        onProjectChange={vi.fn()}
        onNavigate={navigate}
      >
        <p>Workspace</p>
      </AppShell>,
    );
    const sidebar = within(screen.getByLabelText("Workbench navigation"));
    const sheetButton = sidebar.getByRole("button", { name: "Sheet" });
    expect(sheetButton.getAttribute("aria-current")).toBe("page");
    fireEvent.click(sidebar.getByRole("button", { name: "Gather" }));
    expect(onSection).toHaveBeenCalledWith("gather");
  });
});

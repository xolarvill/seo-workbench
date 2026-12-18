import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import * as client from "../api/client";
import type { GeoMetricsView, GeoSheetView } from "../api/types";
import { AppShell } from "../components/AppShell";
import { GeoWorkbenchPage } from "../features/geo/GeoWorkbenchPage";

vi.mock("../api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api/client")>();
  return {
    ApiError: actual.ApiError,
    fetchGeoMetrics: vi.fn(),
    fetchGeoSheet: vi.fn(),
    createGeoEngine: vi.fn(),
    createGeoQuestion: vi.fn(),
    createGeoSet: vi.fn(),
    deleteGeoEngine: vi.fn(),
    deleteGeoObservation: vi.fn(),
    deleteGeoQuestion: vi.fn(),
    deleteGeoSet: vi.fn(),
    reorderGeoQuestions: vi.fn(),
    reorderGeoSets: vi.fn(),
    saveGeoGrounding: vi.fn(),
    saveGeoObservation: vi.fn(),
    updateGeoEngine: vi.fn(),
    updateGeoQuestion: vi.fn(),
    updateGeoSet: vi.fn(),
  };
});

const revision = "a".repeat(64);
const nextRevision = "b".repeat(64);

const sheet: GeoSheetView = {
  ok: true,
  schema_version: "geo-sheet-v2",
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
  sets: [
    { id: "set-base", name: "Base questions", note: "" },
  ],
  questions: [
    { id: "q-1", text: "best calming chews for dogs", family: "Category", branded: false, note: "", set_id: "set-base" },
    { id: "q-2", text: "is Neational good for senior dogs", family: "", branded: true, note: "", set_id: "set-base" },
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
    sets: 1,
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

const multiSheet: GeoSheetView = {
  ...sheet,
  sets: [
    sheet.sets[0],
    { id: "set-brand", name: "Branded checks", note: "Accuracy" },
  ],
  questions: [
    { ...sheet.questions[0], set_id: "set-base" },
    { ...sheet.questions[1], set_id: "set-brand" },
  ],
  observations: [],
  cells: [
    { question_id: "q-1", engine_id: "chatgpt", status: "not_observed", observation: null },
    { question_id: "q-1", engine_id: "claude", status: "not_observed", observation: null },
    { question_id: "q-2", engine_id: "chatgpt", status: "not_observed", observation: null },
    { question_id: "q-2", engine_id: "claude", status: "not_observed", observation: null },
  ],
  summary: {
    ...sheet.summary,
    sets: 2,
    observed_cells: 0,
    not_observed_cells: 4,
    answered_cells: 0,
    coverage: 0,
  },
};

const metricsFixture: GeoMetricsView = {
  ok: true,
  schema_version: "geo-metrics-v1",
  store_path: "projects/neational/strategy/geo-questions.json",
  scope: { set_id: "set-base", engine_id: null },
  grounding: {
    brand: "Neational",
    site: "https://neational.com",
    owned_host: "neational.com",
    competitors: ["Chewy", "Zesty Paws"],
  },
  neutral: {
    questions: 1,
    cells: 2,
    observed_cells: 1,
    not_observed_cells: 1,
    answered_cells: 1,
    no_answer_cells: 0,
    blocked_cells: 0,
    anonymous_cells: 1,
    signed_in_cells: 0,
    coverage: { count: 1, denominator: 2, rate: 0.5 },
    mention_rate: { count: 1, denominator: 1, rate: 1 },
    text_mention_rate: { count: 1, denominator: 1, rate: 1 },
    recommendation_rate: { count: 1, denominator: 1, rate: 1 },
    citation_rate: { count: 1, denominator: 1, rate: 1 },
    owned_url_citation_rate: { count: 1, denominator: 1, rate: 1 },
    cited_not_mentioned: 0,
    up_for_grabs: 0,
  },
  branded: {
    questions: 0,
    cells: 0,
    observed_cells: 0,
    not_observed_cells: 0,
    answered_cells: 0,
    no_answer_cells: 0,
    blocked_cells: 0,
    anonymous_cells: 0,
    signed_in_cells: 0,
    coverage: { count: 0, denominator: 0, rate: null },
    mention_rate: { count: 0, denominator: 0, rate: null },
    text_mention_rate: { count: 0, denominator: 0, rate: null },
    recommendation_rate: { count: 0, denominator: 0, rate: null },
    citation_rate: { count: 0, denominator: 0, rate: null },
    owned_url_citation_rate: { count: 0, denominator: 0, rate: null },
    cited_not_mentioned: 0,
    up_for_grabs: 0,
  },
  all: {
    questions: 1,
    cells: 2,
    observed_cells: 1,
    not_observed_cells: 1,
    answered_cells: 1,
    no_answer_cells: 0,
    blocked_cells: 0,
    anonymous_cells: 1,
    signed_in_cells: 0,
    coverage: { count: 1, denominator: 2, rate: 0.5 },
    mention_rate: { count: 1, denominator: 1, rate: 1 },
    text_mention_rate: { count: 1, denominator: 1, rate: 1 },
    recommendation_rate: { count: 1, denominator: 1, rate: 1 },
    citation_rate: { count: 1, denominator: 1, rate: 1 },
    owned_url_citation_rate: { count: 1, denominator: 1, rate: 1 },
    cited_not_mentioned: 0,
    up_for_grabs: 0,
  },
  by_set: [],
  by_engine: [
    {
      id: "chatgpt",
      label: "ChatGPT",
      neutral: {
        questions: 1,
        cells: 1,
        observed_cells: 1,
        not_observed_cells: 0,
        answered_cells: 1,
        no_answer_cells: 0,
        blocked_cells: 0,
        anonymous_cells: 1,
        signed_in_cells: 0,
        coverage: { count: 1, denominator: 1, rate: 1 },
        mention_rate: { count: 1, denominator: 1, rate: 1 },
        text_mention_rate: { count: 1, denominator: 1, rate: 1 },
        recommendation_rate: { count: 1, denominator: 1, rate: 1 },
        citation_rate: { count: 1, denominator: 1, rate: 1 },
        owned_url_citation_rate: { count: 1, denominator: 1, rate: 1 },
        cited_not_mentioned: 0,
        up_for_grabs: 0,
      },
      branded: {
        questions: 0,
        cells: 0,
        observed_cells: 0,
        not_observed_cells: 0,
        answered_cells: 0,
        no_answer_cells: 0,
        blocked_cells: 0,
        anonymous_cells: 0,
        signed_in_cells: 0,
        coverage: { count: 0, denominator: 0, rate: null },
        mention_rate: { count: 0, denominator: 0, rate: null },
        text_mention_rate: { count: 0, denominator: 0, rate: null },
        recommendation_rate: { count: 0, denominator: 0, rate: null },
        citation_rate: { count: 0, denominator: 0, rate: null },
        owned_url_citation_rate: { count: 0, denominator: 0, rate: null },
        cited_not_mentioned: 0,
        up_for_grabs: 0,
      },
    },
    {
      id: "claude",
      label: "Claude",
      neutral: {
        questions: 1,
        cells: 1,
        observed_cells: 0,
        not_observed_cells: 1,
        answered_cells: 0,
        no_answer_cells: 0,
        blocked_cells: 0,
        anonymous_cells: 0,
        signed_in_cells: 0,
        coverage: { count: 0, denominator: 1, rate: 0 },
        mention_rate: { count: 0, denominator: 0, rate: null },
        text_mention_rate: { count: 0, denominator: 0, rate: null },
        recommendation_rate: { count: 0, denominator: 0, rate: null },
        citation_rate: { count: 0, denominator: 0, rate: null },
        owned_url_citation_rate: { count: 0, denominator: 0, rate: null },
        cited_not_mentioned: 0,
        up_for_grabs: 0,
      },
      branded: {
        questions: 0,
        cells: 0,
        observed_cells: 0,
        not_observed_cells: 0,
        answered_cells: 0,
        no_answer_cells: 0,
        blocked_cells: 0,
        anonymous_cells: 0,
        signed_in_cells: 0,
        coverage: { count: 0, denominator: 0, rate: null },
        mention_rate: { count: 0, denominator: 0, rate: null },
        text_mention_rate: { count: 0, denominator: 0, rate: null },
        recommendation_rate: { count: 0, denominator: 0, rate: null },
        citation_rate: { count: 0, denominator: 0, rate: null },
        owned_url_citation_rate: { count: 0, denominator: 0, rate: null },
        cited_not_mentioned: 0,
        up_for_grabs: 0,
      },
    },
  ],
  competitor_ranking: [
    { rank: 1, name: "Neational", is_brand: true, mentions: 1, denominator: 1, exposure_rate: 1, missed_by_brand: 0, engines: { chatgpt: 1 } },
    { rank: 2, name: "Chewy", is_brand: false, mentions: 1, denominator: 1, exposure_rate: 1, missed_by_brand: 0, engines: { chatgpt: 1 } },
  ],
  cited_pages: [
    { url: "https://neational.com/calming-chews", host: "neational.com", owned: true, citations: 1, neutral_citations: 1, questions: 1, engines: 1 },
    { url: "https://vetguide.example/dogs", host: "vetguide.example", owned: false, citations: 1, neutral_citations: 1, questions: 1, engines: 1 },
  ],
  cited_domains: [
    { host: "neational.com", owned: true, citations: 1, pages: 1, questions: 1, engines: 1 },
    { host: "vetguide.example", owned: false, citations: 1, pages: 1, questions: 1, engines: 1 },
  ],
  revision,
};

describe("GEO question sheet workbench", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(client.fetchGeoSheet).mockResolvedValue(sheet);
    vi.mocked(client.fetchGeoMetrics).mockResolvedValue(metricsFixture);
    vi.mocked(client.saveGeoObservation).mockResolvedValue(sheet);
    vi.mocked(client.createGeoQuestion).mockResolvedValue(sheet);
    vi.mocked(client.updateGeoQuestion).mockResolvedValue(sheet);
    vi.mocked(client.deleteGeoQuestion).mockResolvedValue(sheet);
    vi.mocked(client.reorderGeoQuestions).mockResolvedValue(sheet);
    vi.mocked(client.reorderGeoSets).mockResolvedValue(multiSheet);
    vi.mocked(client.createGeoEngine).mockResolvedValue(sheet);
    vi.mocked(client.updateGeoEngine).mockResolvedValue(sheet);
    vi.mocked(client.deleteGeoEngine).mockResolvedValue(sheet);
    vi.mocked(client.createGeoSet).mockResolvedValue(sheet);
    vi.mocked(client.updateGeoSet).mockResolvedValue(sheet);
    vi.mocked(client.deleteGeoSet).mockResolvedValue(sheet);
    vi.mocked(client.saveGeoGrounding).mockResolvedValue(sheet);
  });

  it("renders questions as rows, AI targets as columns, and captures a cell answer", async () => {
    render(<GeoWorkbenchPage projectId="neational" refreshKey={0} />);

    await screen.findByText("best calming chews for dogs");
    expect(screen.getByRole("columnheader", { name: /ChatGPT/ })).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: /Claude/ })).toBeTruthy();
    expect(screen.getByText((_content, node) => node?.tagName === "SPAN" && node.textContent === "1/4 cells")).toBeTruthy();

    const observedCell = screen.getByRole("button", { name: "best calming chews for dogs — ChatGPT: Answered" });
    expect(within(observedCell).getByText(/vet-formulated chews/)).toBeTruthy();
    expect(within(observedCell).getByTitle("Mentioned: yes")).toBeTruthy();
    expect(within(observedCell).getByText("1 cited")).toBeTruthy();
    expect(screen.getByRole("button", { name: "best calming chews for dogs — Claude: Not observed" })).toBeTruthy();

    fireEvent.click(observedCell);
    const answerField = await screen.findByLabelText("Answer text");
    expect((answerField as HTMLTextAreaElement).value).toContain("vet-formulated chews");
    expect((screen.getByLabelText("Anonymous mode") as HTMLInputElement).checked).toBe(true);

    fireEvent.change(answerField, { target: { value: "Updated pasted answer." } });
    const details = screen.getByText("Capture conditions & date").closest("details")!;
    fireEvent.click(screen.getByText("Capture conditions & date"));
    details.open = true;
    fireEvent(details, new Event("toggle"));
    fireEvent.change(screen.getByLabelText("Captured at"), { target: { value: "2026-12-15" } });
    expect(details.open).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Recommended: Yes" }));
    fireEvent.click(screen.getByRole("button", { name: "Mentioned: Yes" }));
    fireEvent.click(screen.getByRole("button", { name: "Save capture" }));

    await waitFor(() => expect(client.saveGeoObservation).toHaveBeenCalledWith(
      "neational",
      expect.objectContaining({
        question_id: "q-1",
        engine_id: "chatgpt",
        answer: "Updated pasted answer.",
        status: "answered",
        captured_at: "2026-12-15",
        citations: ["https://example.org/chews"],
        signals: { mentioned: null, recommended: true, cited: null },
        capture: expect.objectContaining({ anonymous: true, logged_out: true, session: "incognito desktop" }),
      }),
      revision,
    ));
    await waitFor(() => expect(screen.queryByLabelText("Answer text")).toBeNull());
  });

  it("walks pending cells column-first via Capture next and Save & next", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const afterQ2ChatGpt: GeoSheetView = {
      ...sheet,
      revision: nextRevision,
      cells: sheet.cells.map((cell) =>
        cell.question_id === "q-2" && cell.engine_id === "chatgpt"
          ? {
              ...cell,
              status: "answered",
              observation: {
                id: "o-2",
                question_id: "q-2",
                engine_id: "chatgpt",
                status: "answered",
                answer: "Yes, for calm support.",
                citations: [],
                signals: { mentioned: true, recommended: null, cited: null },
                capture: { anonymous: true, logged_out: true, session: "", note: "" },
                captured_at: "2026-12-14",
                note: "",
              },
            }
          : cell,
      ),
    };
    vi.mocked(client.saveGeoObservation).mockResolvedValueOnce(afterQ2ChatGpt);

    render(<GeoWorkbenchPage projectId="neational" refreshKey={0} />);
    await screen.findByText("best calming chews for dogs");

    fireEvent.click(screen.getByRole("button", { name: /Capture next \(3\)/ }));
    const captureDialog = await screen.findByRole("dialog", { name: "Capture answer" });
    expect(within(captureDialog).getByText("is Neational good for senior dogs")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Copy question/ }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("is Neational good for senior dogs"));

    fireEvent.change(screen.getByLabelText("Answer text"), { target: { value: "Yes, for calm support." } });
    fireEvent.click(screen.getByRole("button", { name: "Save & next" }));

    await waitFor(() => expect(client.saveGeoObservation).toHaveBeenCalledWith(
      "neational",
      expect.objectContaining({ question_id: "q-2", engine_id: "chatgpt", answer: "Yes, for calm support." }),
      revision,
    ));
    await waitFor(() => expect(within(screen.getByRole("dialog", { name: "Capture answer" })).getByText("best calming chews for dogs")).toBeTruthy());
    expect(screen.getByText(/Base questions · Claude/)).toBeTruthy();
  });

  it("supports question CRUD, reordering, and consolidated Sheet settings", async () => {
    render(<GeoWorkbenchPage projectId="neational" refreshKey={0} />);
    await screen.findByText("best calming chews for dogs");

    fireEvent.click(screen.getByRole("button", { name: "Question" }));
    fireEvent.change(await screen.findByLabelText("Question text"), { target: { value: "what are the best calming chews" } });
    fireEvent.change(screen.getByLabelText("Question family"), { target: { value: "Category" } });
    fireEvent.click(screen.getByRole("button", { name: "Add question" }));
    await waitFor(() => expect(client.createGeoQuestion).toHaveBeenCalledWith(
      "neational",
      { text: "what are the best calming chews", family: "Category", branded: false, note: "", set_id: "set-base" },
      revision,
    ));
    await waitFor(() => expect(screen.queryByLabelText("Question text")).toBeNull());

    const firstRow = screen.getByText("best calming chews for dogs").closest("tr")!;
    fireEvent.click(within(firstRow).getByRole("button", { name: "Move question down" }));
    await waitFor(() => expect(client.reorderGeoQuestions).toHaveBeenCalledWith("neational", ["q-2", "q-1"], revision, "set-base"));

    fireEvent.click(screen.getByText("best calming chews for dogs"));
    fireEvent.click(await screen.findByRole("button", { name: "Remove question" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm remove question" }));
    await waitFor(() => expect(client.deleteGeoQuestion).toHaveBeenCalledWith("neational", "q-1", revision));

    fireEvent.click(screen.getByRole("button", { name: "Sheet settings" }));
    fireEvent.change(await screen.findByLabelText("New AI target"), { target: { value: "Grok" } });
    fireEvent.change(screen.getByLabelText("New AI target URL"), { target: { value: "https://grok.com/" } });
    fireEvent.click(screen.getByRole("button", { name: "Add target" }));
    await waitFor(() => expect(client.createGeoEngine).toHaveBeenCalledWith(
      "neational",
      { label: "Grok", url: "https://grok.com/" },
      revision,
    ));

    fireEvent.click(screen.getByRole("button", { name: "Edit ChatGPT" }));
    fireEvent.change(screen.getByLabelText("Label for ChatGPT"), { target: { value: "ChatGPT Search" } });
    fireEvent.click(screen.getByRole("button", { name: "Save target" }));
    await waitFor(() => expect(client.updateGeoEngine).toHaveBeenCalledWith(
      "neational",
      "chatgpt",
      { label: "ChatGPT Search", url: "https://chatgpt.com/", anonymous_default: true },
      revision,
    ));

    fireEvent.change(screen.getByLabelText("Grounding aliases"), { target: { value: "Neational\nNeational Pets" } });
    fireEvent.change(screen.getByLabelText("Grounding competitors"), { target: { value: "Chewy\nZesty Paws" } });
    fireEvent.click(screen.getByRole("button", { name: "Save grounding" }));
    await waitFor(() => expect(client.saveGeoGrounding).toHaveBeenCalledWith(
      "neational",
      expect.objectContaining({
        market: "US English",
        aliases: ["Neational", "Neational Pets"],
        competitors: ["Chewy", "Zesty Paws"],
        brand: "Neational",
      }),
      revision,
    ));
    await waitFor(() => expect(screen.queryByLabelText("Grounding market")).toBeNull());
  });

  it("switches sets via dock tabs and manages sets in the popover", async () => {
    vi.mocked(client.fetchGeoSheet).mockResolvedValue(multiSheet);
    vi.mocked(client.createGeoSet).mockResolvedValue(multiSheet);
    vi.mocked(client.updateGeoSet).mockResolvedValue(multiSheet);
    render(<GeoWorkbenchPage projectId="neational" refreshKey={0} />);
    await screen.findByText("best calming chews for dogs");
    expect(screen.queryByText("is Neational good for senior dogs")).toBeNull();

    const setTabs = screen.getByRole("tablist", { name: "Question sets" });
    fireEvent.click(within(setTabs).getByRole("tab", { name: /Branded checks/ }));
    expect(screen.queryByText("best calming chews for dogs")).toBeNull();
    expect(screen.getByText("is Neational good for senior dogs")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Question" }));
    const questionSetSelect = await screen.findByLabelText("Question set");
    expect((questionSetSelect as HTMLSelectElement).value).toBe("set-brand");
    fireEvent.click(screen.getByRole("button", { name: "Close details" }));

    fireEvent.click(screen.getByRole("button", { name: "Manage question sets" }));
    fireEvent.change(await screen.findByLabelText("New set name"), { target: { value: "Comparison" } });
    fireEvent.click(screen.getByRole("button", { name: "Add set" }));
    await waitFor(() => expect(client.createGeoSet).toHaveBeenCalledWith(
      "neational",
      { name: "Comparison", note: "" },
      revision,
    ));

    expect((screen.getByRole("button", { name: "Move set Base questions up" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Move set Branded checks up" }));
    await waitFor(() => expect(client.reorderGeoSets).toHaveBeenCalledWith("neational", ["set-brand", "set-base"], revision));

    fireEvent.click(screen.getByRole("button", { name: "Rename set Branded checks" }));
    fireEvent.change(screen.getByLabelText("Set name for Branded checks"), { target: { value: "Brand accuracy" } });
    fireEvent.change(screen.getByLabelText("Set goal"), { target: { value: "recommendation" } });
    fireEvent.click(screen.getByRole("button", { name: "Save set Branded checks" }));
    await waitFor(() => expect(client.updateGeoSet).toHaveBeenCalledWith(
      "neational",
      "set-brand",
      { name: "Brand accuracy", note: "Accuracy", goal: "recommendation" },
      revision,
    ));

    fireEvent.click(screen.getByRole("button", { name: "Delete set Branded checks" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm delete set Branded checks" }));
    await waitFor(() => expect(client.deleteGeoSet).toHaveBeenCalledWith("neational", "set-brand", revision));
  });

  it("reloads the sheet and warns on a 409 revision conflict", async () => {
    const refreshed: GeoSheetView = { ...sheet, revision: nextRevision };
    vi.mocked(client.fetchGeoSheet).mockResolvedValueOnce(sheet).mockResolvedValueOnce(refreshed);
    vi.mocked(client.saveGeoObservation).mockRejectedValueOnce(new client.ApiError(409, "Workbench request failed with 409", { code: "revision_conflict", current_revision: nextRevision }));

    render(<GeoWorkbenchPage projectId="neational" refreshKey={0} />);
    await screen.findByText("best calming chews for dogs");

    fireEvent.click(screen.getByRole("button", { name: "best calming chews for dogs — Claude: Not observed" }));
    fireEvent.change(await screen.findByLabelText("Answer text"), { target: { value: "Conflicting paste" } });
    fireEvent.click(screen.getByRole("button", { name: "Save capture" }));

    await waitFor(() => expect(client.fetchGeoSheet).toHaveBeenCalledTimes(2));
    expect((await screen.findAllByRole("alert"))[0].textContent).toContain("changed in another session");
  });

  it("switches to Metrics view, renders visibility rates, competitor ranking, and filters cited pages", async () => {
    vi.mocked(client.fetchGeoSheet).mockResolvedValue(multiSheet);
    render(<GeoWorkbenchPage projectId="neational" refreshKey={0} />);

    await screen.findByText("best calming chews for dogs");
    fireEvent.click(screen.getByRole("button", { name: "Metrics" }));

    await waitFor(() => expect(client.fetchGeoMetrics).toHaveBeenCalledWith("neational", { set_id: "set-base" }));
    const kpiRegion = await screen.findByRole("region", { name: "Neutral visibility indicators" });
    expect(within(kpiRegion).getByText("50%")).toBeTruthy();
    expect(within(kpiRegion).getByText("1/2 neutral cells")).toBeTruthy();
    expect(within(kpiRegion).getAllByText("100%").length).toBeGreaterThanOrEqual(3);

    expect(screen.getByText("Competitor exposure ranking")).toBeTruthy();
    expect(screen.getByText("Chewy")).toBeTruthy();
    expect(screen.getByText("By AI target")).toBeTruthy();
    const targetSection = screen.getByText("By AI target").closest("section")!;
    const claudeRow = within(targetSection).getByText("Claude").closest("tr")!;
    expect(within(claudeRow).getAllByText("—").length).toBe(3);

    expect(screen.getByText("https://neational.com/calming-chews")).toBeTruthy();
    expect(screen.getByText("https://vetguide.example/dogs")).toBeTruthy();

    const scopeGroup = screen.getByRole("group", { name: "Cited page scope" });
    fireEvent.click(within(scopeGroup).getByRole("button", { name: "Owned" }));
    expect(screen.getByText("https://neational.com/calming-chews")).toBeTruthy();
    expect(screen.queryByText("https://vetguide.example/dogs")).toBeNull();

    fireEvent.click(within(scopeGroup).getByRole("button", { name: "Third-party" }));
    expect(screen.queryByText("https://neational.com/calming-chews")).toBeNull();
    expect(screen.getByText("https://vetguide.example/dogs")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "All sets" }));
    await waitFor(() => expect(client.fetchGeoMetrics).toHaveBeenCalledWith("neational", {}));
  });

  it("renders per-engine heatmap cells honestly and lets operators add suggested competitors", async () => {
    vi.mocked(client.fetchGeoSheet).mockResolvedValue({
      ...multiSheet,
      grounding: { ...multiSheet.grounding, competitors: ["Chewy"] },
    });
    render(<GeoWorkbenchPage projectId="neational" refreshKey={0} />);

    await screen.findByText("best calming chews for dogs");
    fireEvent.click(screen.getByRole("button", { name: "Metrics" }));

    const chewyRow = (await screen.findByText("Chewy")).closest("tr")!;
    expect(within(chewyRow).getByTitle("Chewy on ChatGPT: 1/1 (100%)").textContent).toBe("100%");
    expect(within(chewyRow).getByTitle("Claude: Not observed").textContent).toBe("—");

    const suggestedHeading = screen.getByText("Suggested competitors");
    const suggestedRegion = suggestedHeading.parentElement!.parentElement!;
    expect(within(suggestedRegion).getByText("vetguide.example")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add vetguide.example as competitor" }));

    await waitFor(() => expect(client.saveGeoGrounding).toHaveBeenCalledWith(
      "neational",
      { competitors: ["Chewy", "vetguide.example"] },
      revision,
    ));
  });
});

describe("GEO navigation", () => {
  it("renders GEO questions as a single nav item without Sheet/Gather subnav", () => {
    const navigate = vi.fn();
    render(
      <AppShell
        projects={[{ id: "neational", path: "projects/neational", name: "Neational", url: "https://neational.com", type: "general", selectable: true, valid_state: true }]}
        selectedProject="neational"
        activeView="geo"
        onProjectChange={vi.fn()}
        onNavigate={navigate}
      >
        <p>Workspace</p>
      </AppShell>,
    );
    const sidebar = within(screen.getByLabelText("Workbench navigation"));
    const geoButton = sidebar.getByRole("button", { name: "GEO questions" });
    expect(geoButton.getAttribute("aria-current")).toBe("page");
    expect(sidebar.queryByRole("button", { name: "Gather" })).toBeNull();
    fireEvent.click(geoButton);
    expect(navigate).toHaveBeenCalledWith("geo");
  });
});

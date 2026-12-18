import { ArrowDown, ArrowUp, Check, Copy, ExternalLink, Layers, Pencil, Plus, Settings2, Trash2 } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import {
  ApiError,
  createGeoEngine,
  createGeoQuestion,
  createGeoSet,
  deleteGeoEngine,
  deleteGeoObservation,
  deleteGeoQuestion,
  deleteGeoSet,
  fetchGeoMetrics,
  fetchGeoSheet,
  reorderGeoQuestions,
  reorderGeoSets,
  saveGeoGrounding,
  saveGeoObservation,
  updateGeoEngine,
  updateGeoQuestion,
  updateGeoSet,
} from "../../api/client";
import type {
  GeoCell,
  GeoEngine,
  GeoGrounding,
  GeoMetricsView,
  GeoObservationInput,
  GeoObservationStatus,
  GeoQuestion,
  GeoRate,
  GeoSet,
  GeoSetGoal,
  GeoSheetView,
  GeoSignals,
} from "../../api/types";
import { Drawer } from "../../components/Drawer";
import { HelpTooltip } from "../../components/HelpTooltip";
import { StatusPill, type StatusTone } from "../../components/StatusPill";
import { ExpandingSearch, GhostIconButton, GhostPopover, WorkbenchFrame, WorkbenchTabs, chrome } from "../../components/WorkbenchChrome";
import { useViewData } from "../../hooks/useWorkbenchData";
import { cn } from "../../lib/utils";
import styles from "./GeoWorkbenchPage.module.css";

type Props = { projectId: string; refreshKey: number };
type CellRef = { questionId: string; engineId: string };
type DrawerState = { kind: "question"; questionId?: string } | { kind: "capture"; questionId: string; engineId: string } | { kind: "settings" } | null;

const EMPTY_PARAMS: Record<string, never> = {};
const FAMILY_SUGGESTIONS = ["Category", "Problem", "Comparison", "Price/Fit"];
const STATUS_OPTIONS: Array<{ value: GeoObservationStatus; label: string }> = [
  { value: "answered", label: "Answered" },
  { value: "no_answer", label: "No answer" },
  { value: "blocked", label: "Blocked" },
];
const STATUS_LABELS: Record<string, string> = {
  not_observed: "Not observed",
  answered: "Answered",
  no_answer: "No answer",
  blocked: "Blocked",
};
const SIGNAL_LABELS: Array<{ key: keyof GeoSignals; short: string; label: string }> = [
  { key: "mentioned", short: "M", label: "Mentioned" },
  { key: "recommended", short: "R", label: "Recommended" },
  { key: "cited", short: "C", label: "Owned site cited" },
];

function fetchGeoView(projectId: string, _params: Record<string, never>) {
  return fetchGeoSheet(projectId);
}

function cellKey(questionId: string, engineId: string) {
  return `${questionId}:${engineId}`;
}

function statusTone(status: string): StatusTone {
  if (status === "answered") return "info";
  if (status === "blocked") return "warning";
  return "neutral";
}

function snippet(text: string, limit = 120) {
  const collapsed = text.replace(/\s+/g, " ").trim();
  return collapsed.length > limit ? `${collapsed.slice(0, limit - 1)}…` : collapsed;
}

function nextPendingCell(sheet: GeoSheetView, setId: string, current?: CellRef): CellRef | null {
  const setQuestions = sheet.questions.filter((question) => question.set_id === setId);
  if (!setQuestions.length || !sheet.engines.length) return null;
  const observedKeys = new Set(sheet.cells.filter((cell) => cell.observation).map((cell) => cellKey(cell.question_id, cell.engine_id)));
  // Walk column-first (one AI engine across questions) so operators stay in one incognito tab.
  const ordered: CellRef[] = [];
  for (const engine of sheet.engines) {
    for (const question of setQuestions) {
      if (!observedKeys.has(cellKey(question.id, engine.id))) {
        ordered.push({ questionId: question.id, engineId: engine.id });
      }
    }
  }
  if (!ordered.length) return null;
  if (!current) return ordered[0];
  const engineIdx = sheet.engines.findIndex((engine) => engine.id === current.engineId);
  const questionIdx = setQuestions.findIndex((question) => question.id === current.questionId);
  const orderedEngines = engineIdx >= 0 ? [...sheet.engines.slice(engineIdx), ...sheet.engines.slice(0, engineIdx)] : sheet.engines;
  for (let offset = 0; offset < orderedEngines.length; offset++) {
    const engine = orderedEngines[offset];
    const startQ = offset === 0 && questionIdx >= 0 ? questionIdx + 1 : 0;
    for (let qi = startQ; qi < setQuestions.length; qi++) {
      const qId = setQuestions[qi].id;
      if (!observedKeys.has(cellKey(qId, engine.id))) return { questionId: qId, engineId: engine.id };
    }
  }
  return ordered.find((item) => item.questionId !== current.questionId || item.engineId !== current.engineId) ?? null;
}

function CaptureForm({ engine, questionText, observation, hasNext, onClear, onSave, saving }: {
  engine: GeoEngine;
  questionText: string;
  observation: GeoCell["observation"];
  hasNext: boolean;
  onClear?: () => Promise<boolean>;
  onSave: (input: GeoObservationInput, advance: boolean) => Promise<boolean>;
  saving: boolean;
}) {
  const [status, setStatus] = useState<GeoObservationStatus>(observation?.status ?? "answered");
  const [answer, setAnswer] = useState(observation?.answer ?? "");
  const [citations, setCitations] = useState((observation?.citations ?? []).join("\n"));
  const [signals, setSignals] = useState<GeoSignals>(observation?.signals ?? { mentioned: null, recommended: null, cited: null });
  const [note, setNote] = useState(observation?.note ?? "");
  const [capturedAt, setCapturedAt] = useState(observation?.captured_at?.slice(0, 10) ?? new Date().toISOString().slice(0, 10));
  const [anonymous, setAnonymous] = useState(observation ? observation.capture.anonymous : engine.anonymous_default);
  const [loggedOut, setLoggedOut] = useState(observation ? observation.capture.logged_out : engine.anonymous_default);
  const [session, setSession] = useState(observation?.capture.session ?? "");
  const [captureNote, setCaptureNote] = useState(observation?.capture.note ?? "");
  const [copied, setCopied] = useState(false);

  const nonDefaultCapture = !anonymous || !loggedOut || Boolean(session || captureNote);
  const [detailsOpen, setDetailsOpen] = useState(nonDefaultCapture);
  const payload = (): GeoObservationInput => ({
    status,
    answer,
    citations: citations.split(/\r?\n/).map((line) => line.trim()).filter(Boolean),
    signals,
    capture: { anonymous, logged_out: loggedOut, session, note: captureNote },
    captured_at: capturedAt,
    note,
  });

  const copyQuestion = async () => {
    try {
      await navigator.clipboard.writeText(questionText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      // Clipboard may be unavailable in restricted contexts.
    }
  };

  const toggleSignal = (key: keyof GeoSignals, value: boolean) => {
    setSignals((current) => ({ ...current, [key]: current[key] === value ? null : value }));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    await onSave(payload(), false);
  };

  return (
    <form className={styles.form} onSubmit={submit}>
      <div className={styles.captureBar}>
        <Button type="button" variant="outline" size="sm" onClick={() => void copyQuestion()}>
          <Copy aria-hidden="true" size={13} />
          {copied ? "Copied" : "Copy question"}
        </Button>
        {engine.url ? (
          <Button asChild variant="outline" size="sm">
            <a href={engine.url} target="_blank" rel="noreferrer">
              Open {engine.label}
              <ExternalLink aria-hidden="true" size={13} />
            </a>
          </Button>
        ) : null}
      </div>

      <label className={styles.field}>
        <span>Answer text</span>
        <textarea aria-label="Answer text" rows={7} value={answer} placeholder="Paste the engine's answer as returned." onChange={(event) => setAnswer(event.target.value)} />
      </label>

      <label className={styles.field}>
        <span>Citations</span>
        <textarea aria-label="Citations" rows={2} value={citations} placeholder="One cited URL per line" onChange={(event) => setCitations(event.target.value)} />
      </label>

      <div className={styles.field}>
        <span>Status</span>
        <div className={styles.segmented} role="group" aria-label="Status">
          {STATUS_OPTIONS.map((option) => (
            <button key={option.value} type="button" aria-pressed={status === option.value} onClick={() => setStatus(option.value)}>
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <div className={styles.signalGrid} role="group" aria-label="Signals">
        {SIGNAL_LABELS.map(({ key, label }) => (
          <div key={key} className={styles.signalItem}>
            <span>{label}</span>
            <div className={styles.triButtons}>
              <button type="button" aria-label={`${label}: Yes`} aria-pressed={signals[key] === true} onClick={() => toggleSignal(key, true)}>Yes</button>
              <button type="button" aria-label={`${label}: No`} aria-pressed={signals[key] === false} onClick={() => toggleSignal(key, false)}>No</button>
            </div>
          </div>
        ))}
      </div>

      <label className={styles.field}>
        <span>Cell note</span>
        <input aria-label="Cell note" value={note} placeholder="Optional note about this answer" onChange={(event) => setNote(event.target.value)} />
      </label>

      <details className={styles.details} open={detailsOpen} onToggle={(event) => setDetailsOpen(event.currentTarget.open)}>
        <summary>
          Capture conditions &amp; date
          {!anonymous || !loggedOut ? <StatusPill value="signed-in" tone="warning" /> : null}
        </summary>
        <div className={styles.detailsBody}>
          <div className={styles.checkRow}>
            <label className={styles.checkField}>
              <input type="checkbox" aria-label="Anonymous mode" checked={anonymous} onChange={(event) => { setAnonymous(event.target.checked); if (event.target.checked) setLoggedOut(true); }} />
              Anonymous mode
            </label>
            <label className={styles.checkField}>
              <input type="checkbox" aria-label="Logged out" checked={loggedOut} onChange={(event) => { setLoggedOut(event.target.checked); if (!event.target.checked) setAnonymous(false); }} />
              Logged out
            </label>
          </div>
          <div className={styles.fieldGrid}>
            <label className={styles.field}>
              <span>Captured at</span>
              <input aria-label="Captured at" type="date" value={capturedAt} onChange={(event) => setCapturedAt(event.target.value)} />
            </label>
            <label className={styles.field}>
              <span>Session condition</span>
              <input aria-label="Session condition" value={session} placeholder="e.g. incognito desktop" onChange={(event) => setSession(event.target.value)} />
            </label>
          </div>
          <label className={styles.field}>
            <span>Capture note</span>
            <input aria-label="Capture note" value={captureNote} placeholder="Model picker, locale…" onChange={(event) => setCaptureNote(event.target.value)} />
          </label>
        </div>
      </details>

      <div className={styles.formActions}>
        {onClear && observation ? (
          <Button type="button" variant="ghost" className="mr-auto text-danger-dark hover:bg-danger-wash hover:text-danger-dark" disabled={saving} onClick={() => void onClear()}>Clear cell</Button>
        ) : null}
        <Button type="submit" variant={hasNext ? "outline" : "default"} disabled={saving}>{saving ? "Saving…" : "Save capture"}</Button>
        {hasNext ? (
          <Button type="button" disabled={saving} onClick={() => void onSave(payload(), true)}>Save &amp; next</Button>
        ) : null}
      </div>
    </form>
  );
}

function QuestionForm({ question, sets, defaultSetId, onRemove, onSave, saving }: {
  question?: GeoQuestion;
  sets: GeoSet[];
  defaultSetId: string;
  onRemove?: () => Promise<boolean>;
  onSave: (input: { text: string; family: string; branded: boolean; note: string; set_id: string }) => Promise<boolean>;
  saving: boolean;
}) {
  const [text, setText] = useState(question?.text ?? "");
  const [family, setFamily] = useState(question?.family ?? "");
  const [branded, setBranded] = useState(question?.branded ?? false);
  const [note, setNote] = useState(question?.note ?? "");
  const [setId, setSetId] = useState(question?.set_id ?? defaultSetId);
  const [confirmRemove, setConfirmRemove] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!text.trim() || !setId) return;
    await onSave({ text, family, branded, note, set_id: setId });
  };

  return (
    <form className={styles.form} onSubmit={submit}>
      <label className={styles.field}>
        <span>Question — asked verbatim</span>
        <textarea aria-label="Question text" rows={3} value={text} placeholder="What would a buyer ask an AI assistant?" onChange={(event) => setText(event.target.value)} />
      </label>
      <div className={styles.fieldGrid}>
        {sets.length > 1 ? (
          <label className={styles.field}>
            <span>Set</span>
            <select aria-label="Question set" value={setId} onChange={(event) => setSetId(event.target.value)}>
              {sets.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
        ) : null}
        <label className={styles.field}>
          <span>Family</span>
          <input aria-label="Question family" list="geo-family-suggestions" value={family} placeholder="Category, Problem, Comparison, Price/Fit…" onChange={(event) => setFamily(event.target.value)} />
          <datalist id="geo-family-suggestions">
            {FAMILY_SUGGESTIONS.map((item) => <option key={item} value={item} />)}
          </datalist>
        </label>
      </div>
      <label className={styles.checkField}>
        <input type="checkbox" aria-label="Branded question" checked={branded} onChange={(event) => setBranded(event.target.checked)} />
        Branded accuracy check
      </label>
      <label className={styles.field}>
        <span>Note</span>
        <textarea aria-label="Question note" rows={2} value={note} placeholder="Why this question is in the set." onChange={(event) => setNote(event.target.value)} />
      </label>
      <div className={styles.formActions}>
        {question && onRemove ? (
          confirmRemove ? (
            <>
              <span className={styles.confirmText}>Removes its answer cells too.</span>
              <Button type="button" variant="outline" size="sm" onClick={() => setConfirmRemove(false)}>Cancel</Button>
              <Button type="button" variant="destructive" size="sm" disabled={saving} onClick={() => void onRemove()}>Confirm remove question</Button>
            </>
          ) : (
            <Button type="button" variant="ghost" className="mr-auto text-danger-dark hover:bg-danger-wash hover:text-danger-dark" disabled={saving} onClick={() => setConfirmRemove(true)}>Remove question</Button>
          )
        ) : null}
        <Button type="submit" disabled={saving || !text.trim() || !setId}>{saving ? "Saving…" : question ? "Save question" : "Add question"}</Button>
      </div>
    </form>
  );
}

function SetsPopover({ sheet, activeSetId, onSelect, onAdd, onUpdate, onMove, onRemove, saving }: {
  sheet: GeoSheetView;
  activeSetId: string;
  onSelect: (setId: string) => void;
  onAdd: (input: { name: string; note: string }) => Promise<boolean>;
  onUpdate: (setId: string, patch: { name: string; note: string; goal: GeoSetGoal }) => Promise<boolean>;
  onMove: (setId: string, delta: number) => void;
  onRemove: (setId: string) => Promise<boolean>;
  saving: boolean;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editNote, setEditNote] = useState("");
  const [editGoal, setEditGoal] = useState<GeoSetGoal>("");
  const [newName, setNewName] = useState("");

  const submitAdd = async (event: FormEvent) => {
    event.preventDefault();
    if (!newName.trim()) return;
    if (await onAdd({ name: newName, note: "" })) setNewName("");
  };

  const submitEdit = async (event: FormEvent, setId: string) => {
    event.preventDefault();
    if (!editName.trim()) return;
    if (await onUpdate(setId, { name: editName, note: editNote, goal: editGoal })) setEditingId(null);
  };

  return (
    <div className={styles.setsManager}>
      <div className={styles.setList}>
        {sheet.sets.map((questionSet, index) => {
          const count = sheet.questions.filter((q) => q.set_id === questionSet.id).length;
          const active = questionSet.id === activeSetId;
          if (editingId === questionSet.id) {
            return (
              <form key={questionSet.id} className={styles.inlineForm} onSubmit={(event) => void submitEdit(event, questionSet.id)}>
                <input aria-label={`Set name for ${questionSet.name}`} value={editName} onChange={(event) => setEditName(event.target.value)} />
                <div className={styles.fieldGrid}>
                  <input aria-label={`Set note for ${questionSet.name}`} value={editNote} placeholder="Optional note" onChange={(event) => setEditNote(event.target.value)} />
                  <select aria-label="Set goal" value={editGoal} onChange={(event) => setEditGoal(event.target.value as GeoSetGoal)}>
                    <option value="">Goal: general</option>
                    <option value="recommendation">Goal: recommendation</option>
                    <option value="citation">Goal: citation</option>
                    <option value="mixed">Goal: mixed</option>
                  </select>
                </div>
                <div className={styles.inlineActions}>
                  <Button type="button" variant="outline" size="sm" onClick={() => setEditingId(null)}>Cancel</Button>
                  <Button type="submit" size="sm" aria-label={`Save set ${questionSet.name}`} disabled={saving || !editName.trim()}>Save</Button>
                </div>
              </form>
            );
          }
          if (confirmDeleteId === questionSet.id) {
            return (
              <div key={questionSet.id} className={styles.inlineConfirm}>
                <span>Delete “{questionSet.name}” &amp; {count} question{count === 1 ? "" : "s"}?</span>
                <div className={styles.inlineActions}>
                  <Button type="button" variant="outline" size="sm" onClick={() => setConfirmDeleteId(null)}>Cancel</Button>
                  <Button type="button" variant="destructive" size="sm" aria-label={`Confirm delete set ${questionSet.name}`} disabled={saving} onClick={async () => { if (await onRemove(questionSet.id)) setConfirmDeleteId(null); }}>Delete set</Button>
                </div>
              </div>
            );
          }
          return (
            <div key={questionSet.id} className={styles.setRow} data-active={active ? "true" : undefined}>
              <button type="button" className={styles.setPick} aria-label={`Use set ${questionSet.name}`} aria-current={active ? "true" : undefined} onClick={() => onSelect(questionSet.id)}>
                {active ? <Check aria-hidden="true" size={12} /> : <span className={styles.setSpacer} />}
                <span className="truncate">{questionSet.name}</span>
                {questionSet.goal ? <em className={styles.goalTag}>{questionSet.goal}</em> : null}
                <small>{count}</small>
              </button>
              <div className={styles.rowIcons}>
                <button type="button" aria-label={`Move set ${questionSet.name} up`} disabled={saving || index <= 0} onClick={() => onMove(questionSet.id, -1)}><ArrowUp aria-hidden="true" size={12} /></button>
                <button type="button" aria-label={`Move set ${questionSet.name} down`} disabled={saving || index >= sheet.sets.length - 1} onClick={() => onMove(questionSet.id, 1)}><ArrowDown aria-hidden="true" size={12} /></button>
                <button type="button" aria-label={`Rename set ${questionSet.name}`} onClick={() => { setConfirmDeleteId(null); setEditName(questionSet.name); setEditNote(questionSet.note); setEditGoal(questionSet.goal ?? ""); setEditingId(questionSet.id); }}><Pencil aria-hidden="true" size={12} /></button>
                <button type="button" aria-label={`Delete set ${questionSet.name}`} disabled={sheet.sets.length <= 1} onClick={() => { setEditingId(null); setConfirmDeleteId(questionSet.id); }}><Trash2 aria-hidden="true" size={12} /></button>
              </div>
            </div>
          );
        })}
      </div>
      <form className={styles.setsAdd} onSubmit={submitAdd}>
        <input aria-label="New set name" value={newName} placeholder="New question set…" onChange={(event) => setNewName(event.target.value)} />
        <Button type="submit" size="sm" disabled={saving || !newName.trim()}>Add set</Button>
      </form>
    </div>
  );
}

function SheetSettings({ sheet, onAddEngine, onUpdateEngine, onRemoveEngine, onSaveGrounding, saving }: {
  sheet: GeoSheetView;
  onAddEngine: (input: { label: string; url: string }) => Promise<boolean>;
  onUpdateEngine: (engineId: string, patch: { label: string; url: string; anonymous_default: boolean }) => Promise<boolean>;
  onRemoveEngine: (engineId: string) => Promise<boolean>;
  onSaveGrounding: (patch: Partial<GeoGrounding>) => Promise<boolean>;
  saving: boolean;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [eLabel, setELabel] = useState("");
  const [eUrl, setEUrl] = useState("");
  const [eAnon, setEAnon] = useState(true);
  const [newLabel, setNewLabel] = useState("");
  const [newUrl, setNewUrl] = useState("");

  const [brand, setBrand] = useState(sheet.grounding.brand);
  const [site, setSite] = useState(sheet.grounding.site);
  const [market, setMarket] = useState(sheet.grounding.market);
  const [audience, setAudience] = useState(sheet.grounding.audience);
  const [aliases, setAliases] = useState(sheet.grounding.aliases.join("\n"));
  const [disambiguation, setDisambiguation] = useState(sheet.grounding.disambiguation.join("\n"));
  const [competitors, setCompetitors] = useState((sheet.grounding.competitors ?? []).join("\n"));
  const [notes, setNotes] = useState(sheet.grounding.notes);

  const submitAddEngine = async (event: FormEvent) => {
    event.preventDefault();
    if (!newLabel.trim()) return;
    if (await onAddEngine({ label: newLabel, url: newUrl })) { setNewLabel(""); setNewUrl(""); }
  };

  const submitGrounding = async (event: FormEvent) => {
    event.preventDefault();
    await onSaveGrounding({
      brand,
      site,
      market,
      audience,
      aliases: aliases.split(/\r?\n/).map((line) => line.trim()).filter(Boolean),
      disambiguation: disambiguation.split(/\r?\n/).map((line) => line.trim()).filter(Boolean),
      competitors: competitors.split(/\r?\n/).map((line) => line.trim()).filter(Boolean),
      notes,
    });
  };

  return (
    <>
      <section>
        <h3>AI targets</h3>
        <div className={styles.engineList}>
          {sheet.engines.map((engine) => {
            const observedCount = sheet.observations.filter((item) => item.engine_id === engine.id).length;
            if (editingId === engine.id) {
              return (
                <div key={engine.id} className={styles.inlineForm}>
                  <div className={styles.fieldGrid}>
                    <label className={styles.field}><span>Label</span><input aria-label={`Label for ${engine.label}`} value={eLabel} onChange={(event) => setELabel(event.target.value)} /></label>
                    <label className={styles.field}><span>URL</span><input aria-label={`URL for ${engine.label}`} value={eUrl} placeholder="https://…" onChange={(event) => setEUrl(event.target.value)} /></label>
                  </div>
                  <div className={styles.inlineActions}>
                    <label className={cn(styles.checkField, "mr-auto")}><input type="checkbox" aria-label={`Anonymous default for ${engine.label}`} checked={eAnon} onChange={(event) => setEAnon(event.target.checked)} />Anonymous default</label>
                    <Button type="button" variant="outline" size="sm" onClick={() => setEditingId(null)}>Cancel</Button>
                    <Button type="button" size="sm" disabled={saving || !eLabel.trim()} onClick={async () => { if (await onUpdateEngine(engine.id, { label: eLabel, url: eUrl, anonymous_default: eAnon })) setEditingId(null); }}>Save target</Button>
                  </div>
                </div>
              );
            }
            if (confirmDeleteId === engine.id) {
              return (
                <div key={engine.id} className={styles.inlineConfirm}>
                  <span>{observedCount ? `Removes ${engine.label} and ${observedCount} captured cell${observedCount === 1 ? "" : "s"}.` : `Remove ${engine.label}?`}</span>
                  <div className={styles.inlineActions}>
                    <Button type="button" variant="outline" size="sm" onClick={() => setConfirmDeleteId(null)}>Cancel</Button>
                    <Button type="button" variant="destructive" size="sm" disabled={saving} onClick={async () => { if (await onRemoveEngine(engine.id)) setConfirmDeleteId(null); }}>Confirm remove</Button>
                  </div>
                </div>
              );
            }
            return (
              <div key={engine.id} className={styles.engineItem}>
                <span className={styles.engineLabel}>
                  <strong>{engine.label}</strong>
                  {engine.url ? <small>{engine.url.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "")}</small> : null}
                </span>
                <div className={styles.rowIcons}>
                  <button type="button" aria-label={`Edit ${engine.label}`} onClick={() => { setConfirmDeleteId(null); setELabel(engine.label); setEUrl(engine.url); setEAnon(engine.anonymous_default); setEditingId(engine.id); }}><Pencil aria-hidden="true" size={12} /></button>
                  <button type="button" aria-label={`Remove ${engine.label}`} onClick={() => { setEditingId(null); setConfirmDeleteId(engine.id); }}><Trash2 aria-hidden="true" size={12} /></button>
                </div>
              </div>
            );
          })}
        </div>
        <form className={styles.engineAdd} onSubmit={submitAddEngine}>
          <input aria-label="New AI target" value={newLabel} placeholder="Target name (e.g. Grok)" onChange={(event) => setNewLabel(event.target.value)} />
          <input aria-label="New AI target URL" value={newUrl} placeholder="https://…" onChange={(event) => setNewUrl(event.target.value)} />
          <Button type="submit" size="sm" disabled={saving || !newLabel.trim()}>Add target</Button>
        </form>
      </section>

      <section className="!border-b-0">
        <h3>Grounding</h3>
        <form className={styles.form} onSubmit={submitGrounding}>
          <div className={styles.fieldGrid}>
            <label className={styles.field}><span>Brand</span><input aria-label="Grounding brand" value={brand} onChange={(event) => setBrand(event.target.value)} /></label>
            <label className={styles.field}><span>Site URL</span><input aria-label="Grounding site" value={site} onChange={(event) => setSite(event.target.value)} /></label>
            <label className={styles.field}><span>Market</span><input aria-label="Grounding market" value={market} placeholder="Region + language" onChange={(event) => setMarket(event.target.value)} /></label>
            <label className={styles.field}><span>Audience</span><input aria-label="Grounding audience" value={audience} placeholder="Who is asking and why" onChange={(event) => setAudience(event.target.value)} /></label>
          </div>
          <label className={styles.field}><span>Brand aliases — one per line</span><textarea aria-label="Grounding aliases" rows={2} value={aliases} onChange={(event) => setAliases(event.target.value)} /></label>
          <label className={styles.field}><span>Competitors — one per line</span><textarea aria-label="Grounding competitors" rows={2} value={competitors} placeholder="Competitor brands for exposure ranking" onChange={(event) => setCompetitors(event.target.value)} /></label>
          <label className={styles.field}><span>Disambiguation terms — one per line</span><textarea aria-label="Grounding disambiguation" rows={2} value={disambiguation} onChange={(event) => setDisambiguation(event.target.value)} /></label>
          <label className={styles.field}><span>Notes</span><textarea aria-label="Grounding notes" rows={2} value={notes} onChange={(event) => setNotes(event.target.value)} /></label>
          <div className={styles.formActions}>
            <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save grounding"}</Button>
          </div>
        </form>
      </section>
    </>
  );
}

function fmtPct(rate: GeoRate) {
  return rate.rate === null ? "—" : `${Math.round(rate.rate * 100)}%`;
}

function fmtRateCell(rate: GeoRate) {
  return rate.rate === null ? "—" : `${Math.round(rate.rate * 100)}% (${rate.count}/${rate.denominator})`;
}

function MetricsPanel({ metrics, loading, error, onOpenSettings }: {
  metrics: GeoMetricsView | null;
  loading: boolean;
  error: string | null;
  onOpenSettings: () => void;
}) {
  const [citationFilter, setCitationFilter] = useState<"all" | "owned" | "third_party">("all");
  if (error) return <p className={styles.error} role="alert">{error}</p>;
  if (!metrics) return <div className={styles.loadingState}>{loading ? "Computing GEO indicators…" : "No metrics available."}</div>;

  const neutral = metrics.neutral;
  const branded = metrics.branded;
  const mentionMetric = neutral.mention_rate.denominator > 0
    ? { value: fmtPct(neutral.mention_rate), sub: `${neutral.mention_rate.count}/${neutral.mention_rate.denominator} neutral` }
    : metrics.grounding.brand && neutral.text_mention_rate.denominator > 0
      ? { value: fmtPct(neutral.text_mention_rate), sub: `${neutral.text_mention_rate.count}/${neutral.text_mention_rate.denominator} text` }
      : { value: "—", sub: "0 assessed" };
  const citedMetric = neutral.citation_rate.denominator > 0
    ? { value: fmtPct(neutral.citation_rate), sub: `${neutral.citation_rate.count}/${neutral.citation_rate.denominator} neutral` }
    : metrics.grounding.owned_host && neutral.owned_url_citation_rate.denominator > 0
      ? { value: fmtPct(neutral.owned_url_citation_rate), sub: `${neutral.owned_url_citation_rate.count}/${neutral.owned_url_citation_rate.denominator} URLs` }
      : { value: "—", sub: "0 assessed" };

  const visiblePages = metrics.cited_pages.filter((page) =>
    citationFilter === "all" ? true : citationFilter === "owned" ? page.owned : !page.owned,
  );

  return (
    <div className={styles.metricsWrap}>
      <div className={styles.kpiStrip} role="region" aria-label="Neutral visibility indicators">
        <div className={styles.kpiCell}>
          <span>Coverage</span>
          <strong>{fmtPct(neutral.coverage)}</strong>
          <small>{neutral.observed_cells}/{neutral.cells} neutral cells</small>
        </div>
        <div className={styles.kpiCell}>
          <span>Mention / exposure</span>
          <strong>{mentionMetric.value}</strong>
          <small>{mentionMetric.sub}</small>
        </div>
        <div className={styles.kpiCell}>
          <span>Recommendation</span>
          <strong>{fmtPct(neutral.recommendation_rate)}</strong>
          <small>{neutral.recommendation_rate.count}/{neutral.recommendation_rate.denominator} neutral</small>
        </div>
        <div className={styles.kpiCell}>
          <span>Owned citation</span>
          <strong>{citedMetric.value}</strong>
          <small>{citedMetric.sub}{neutral.owned_url_citation_rate.denominator ? ` · ${neutral.owned_url_citation_rate.count} URL hits` : ""}</small>
        </div>
      </div>

      {branded.questions || neutral.cited_not_mentioned || neutral.up_for_grabs || metrics.all.signed_in_cells ? (
        <p className={styles.metricsNote}>
          {branded.questions ? <span>Branded ({branded.questions}): <b>{fmtRateCell(branded.mention_rate)}</b> mention · <b>{fmtRateCell(branded.citation_rate)}</b> cited</span> : null}
          {neutral.cited_not_mentioned ? <span>Cited without name: <b>{neutral.cited_not_mentioned}</b></span> : null}
          {neutral.up_for_grabs ? <span>Up for grabs: <b>{neutral.up_for_grabs}</b></span> : null}
          {metrics.all.signed_in_cells ? <span>Signed-in captures: <b>{metrics.all.signed_in_cells}</b></span> : null}
        </p>
      ) : null}

      <div className={styles.metricsGrid}>
        <section className={styles.metricsCard}>
          <div className={styles.metricsCardHead}>
            <h3>Competitor exposure ranking</h3>
            {!metrics.grounding.competitors.length ? (
              <button type="button" className={styles.linkButton} onClick={onOpenSettings}>Add competitors in Sheet settings</button>
            ) : <small>neutral answered</small>}
          </div>
          {metrics.competitor_ranking.length ? (
            <table className={styles.metricsTable}>
              <thead><tr><th>#</th><th>Brand</th><th>Mentions</th><th>Exposure</th><th>Missed by us</th></tr></thead>
              <tbody>
                {metrics.competitor_ranking.map((row) => (
                  <tr key={row.name} className={row.is_brand ? styles.brandRow : undefined}>
                    <td className={styles.monoCell}>{row.rank ?? "—"}</td>
                    <td><strong>{row.name}</strong>{row.is_brand ? <em className={styles.brandTag}>you</em> : null}</td>
                    <td className={styles.monoCell}>{row.mentions}/{row.denominator}</td>
                    <td className={styles.monoCell}>{row.exposure_rate === null ? "—" : `${Math.round(row.exposure_rate * 100)}%`}</td>
                    <td className={styles.monoCell}>{row.is_brand ? "—" : row.missed_by_brand}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className={styles.emptyMetrics}>Set grounding brand &amp; competitors to track exposure.</p>}
        </section>

        <section className={styles.metricsCard}>
          <div className={styles.metricsCardHead}>
            <h3>By AI target</h3>
            <small>neutral</small>
          </div>
          <table className={styles.metricsTable}>
            <thead><tr><th>Target</th><th>Observed</th><th>Mention</th><th>Recommend</th><th>Cited</th></tr></thead>
            <tbody>
              {metrics.by_engine.map((item) => (
                <tr key={item.id}>
                  <td><strong>{item.label}</strong></td>
                  <td className={styles.monoCell}>{item.neutral.observed_cells}/{item.neutral.cells}</td>
                  <td className={styles.monoCell}>{fmtRateCell(item.neutral.mention_rate)}</td>
                  <td className={styles.monoCell}>{fmtRateCell(item.neutral.recommendation_rate)}</td>
                  <td className={styles.monoCell}>{fmtRateCell(item.neutral.citation_rate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>

      <section className={styles.metricsCard}>
        <div className={styles.metricsCardHead}>
          <h3>Cited pages</h3>
          <div className={styles.inlineFilters} role="group" aria-label="Cited page scope">
            {([["all", "All"], ["owned", "Owned"], ["third_party", "Third-party"]] as const).map(([key, label]) => (
              <button key={key} type="button" aria-pressed={citationFilter === key} onClick={() => setCitationFilter(key)}>{label}</button>
            ))}
          </div>
        </div>
        {metrics.cited_domains.length ? (
          <p className={styles.domainStrip}>
            Top domains: {metrics.cited_domains.slice(0, 6).map((item) => `${item.host} (${item.citations}×)`).join(" · ")}
          </p>
        ) : null}
        {visiblePages.length ? (
          <table className={styles.metricsTable}>
            <thead><tr><th>Page</th><th>Scope</th><th>Citations</th><th>Questions</th><th>Targets</th></tr></thead>
            <tbody>
              {visiblePages.map((page) => (
                <tr key={page.url}>
                  <td className={styles.urlCell}><a href={page.url} target="_blank" rel="noreferrer">{page.url}</a></td>
                  <td><StatusPill value={page.owned ? "owned" : "third-party"} tone={page.owned ? "info" : "neutral"} /></td>
                  <td className={styles.monoCell}>{page.citations}</td>
                  <td className={styles.monoCell}>{page.questions}</td>
                  <td className={styles.monoCell}>{page.engines}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <p className={styles.emptyMetrics}>No citations recorded in this scope yet.</p>}
      </section>
    </div>
  );
}

export function GeoWorkbenchPage({ projectId, refreshKey }: Props) {
  const { data: sheet, error, loading, setData } = useViewData<GeoSheetView, Record<string, never>>(projectId, EMPTY_PARAMS, refreshKey, fetchGeoView);
  const [query, setQuery] = useState("");
  const [view, setView] = useState<"sheet" | "metrics">("sheet");
  const [metricsScope, setMetricsScope] = useState<"set" | "all">("set");
  const [drawer, setDrawer] = useState<DrawerState>(null);
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [selectedSetId, setSelectedSetId] = useState("");

  const resolvedSetId = sheet ? (sheet.sets.find((item) => item.id === selectedSetId)?.id ?? sheet.sets[0]?.id ?? "") : "";
  const metricsParams = useMemo<{ set_id?: string }>(
    () => (metricsScope === "all" || !resolvedSetId ? {} : { set_id: resolvedSetId }),
    [metricsScope, resolvedSetId],
  );
  const {
    data: metrics,
    error: metricsError,
    loading: metricsLoading,
  } = useViewData<GeoMetricsView, { set_id?: string }>(
    projectId,
    metricsParams,
    `${refreshKey}:${sheet?.revision ?? ""}`,
    fetchGeoMetrics,
    view === "metrics" && Boolean(sheet),
  );

  const openDrawer = (next: DrawerState) => { setActionError(null); setDrawer(next); };
  const closeDrawer = () => { setActionError(null); setDrawer(null); };

  const run = async (request: () => Promise<GeoSheetView>): Promise<GeoSheetView | null> => {
    setSaving(true);
    setActionError(null);
    try {
      const next = await request();
      setData(next);
      return next;
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 409) {
        try {
          setData(await fetchGeoSheet(projectId));
        } catch {
          // Keep current view if reload fails.
        }
        setActionError("The GEO sheet changed in another session. Reloaded the latest version; review and apply again.");
      } else {
        setActionError(reason instanceof Error ? reason.message : "The GEO sheet could not be updated.");
      }
      return null;
    } finally {
      setSaving(false);
    }
  };

  if (!sheet) {
    return (
      <section className={styles.page} aria-labelledby="geo-heading">
        <h1 id="geo-heading" className="srOnly">GEO questions</h1>
        <div className={styles.loadingState} role="status">{error ? <p role="alert" className={styles.error}>{error}</p> : "Loading GEO question sheet"}</div>
      </section>
    );
  }

  const cellMap = new Map(sheet.cells.map((cell) => [cellKey(cell.question_id, cell.engine_id), cell]));
  const engineById = new Map(sheet.engines.map((engine) => [engine.id, engine]));
  const questionById = new Map(sheet.questions.map((question) => [question.id, question]));
  const setById = new Map(sheet.sets.map((item) => [item.id, item]));
  const activeSet = setById.get(selectedSetId) ?? sheet.sets[0];
  const activeSetId = activeSet?.id ?? "";
  const setQuestions = sheet.questions.filter((question) => question.set_id === activeSetId);
  const needle = query.trim().toLowerCase();
  const filteredQuestions = setQuestions.filter((question) => !needle || [question.text, question.family, question.note].some((value) => value.toLowerCase().includes(needle)));

  const setTotalCells = setQuestions.length * sheet.engines.length;
  let setAnswered = 0;
  let setNoAnswer = 0;
  let setBlocked = 0;
  for (const question of setQuestions) {
    for (const engine of sheet.engines) {
      const obs = cellMap.get(cellKey(question.id, engine.id))?.observation;
      if (obs) {
        if (obs.status === "no_answer") setNoAnswer += 1;
        else if (obs.status === "blocked") setBlocked += 1;
        else setAnswered += 1;
      }
    }
  }
  const setObserved = setAnswered + setNoAnswer + setBlocked;
  const setCoverage = setTotalCells ? setObserved / setTotalCells : 0;
  const pendingInSetCount = setTotalCells - setObserved;
  const firstPending = nextPendingCell(sheet, activeSetId);

  const saveQuestion = async (questionId: string | undefined, input: { text: string; family: string; branded: boolean; note: string; set_id: string }) => {
    const next = await run(() => (questionId ? updateGeoQuestion(projectId, questionId, input, sheet.revision) : createGeoQuestion(projectId, input, sheet.revision)));
    if (next) closeDrawer();
    return Boolean(next);
  };
  const removeQuestion = async (questionId: string) => {
    const next = await run(() => deleteGeoQuestion(projectId, questionId, sheet.revision));
    if (next) closeDrawer();
    return Boolean(next);
  };
  const moveQuestion = async (questionId: string, delta: number) => {
    if (!activeSet) return;
    const ids = setQuestions.map((question) => question.id);
    const index = ids.indexOf(questionId);
    const target = index + delta;
    if (index < 0 || target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    await run(() => reorderGeoQuestions(projectId, ids, sheet.revision, activeSet.id));
  };
  const addSet = async (input: { name: string; note: string }) => {
    const existing = new Set(sheet.sets.map((item) => item.id));
    const next = await run(() => createGeoSet(projectId, input, sheet.revision));
    const created = next?.sets.find((item) => !existing.has(item.id));
    if (created) setSelectedSetId(created.id);
    return Boolean(next);
  };
  const moveSet = async (setId: string, delta: number) => {
    const ids = sheet.sets.map((item) => item.id);
    const index = ids.indexOf(setId);
    const target = index + delta;
    if (index < 0 || target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    await run(() => reorderGeoSets(projectId, ids, sheet.revision));
  };
  const removeSet = async (setId: string) => {
    const next = await run(() => deleteGeoSet(projectId, setId, sheet.revision));
    if (next && setId === activeSetId && next.sets[0]) setSelectedSetId(next.sets[0].id);
    return Boolean(next);
  };
  const saveCapture = async (questionId: string, engineId: string, input: GeoObservationInput, advance: boolean) => {
    const next = await run(() => saveGeoObservation(projectId, { ...input, question_id: questionId, engine_id: engineId }, sheet.revision));
    if (!next) return false;
    if (advance) {
      const targetSetId = questionById.get(questionId)?.set_id ?? activeSetId;
      const upcoming = nextPendingCell(next, targetSetId, { questionId, engineId });
      setDrawer(upcoming ? { kind: "capture", ...upcoming } : null);
    } else if (drawer?.kind === "capture") {
      closeDrawer();
    }
    return true;
  };
  const clearCapture = async (questionId: string, engineId: string) => {
    const next = await run(() => deleteGeoObservation(projectId, questionId, engineId, sheet.revision));
    if (next && drawer?.kind === "capture") closeDrawer();
    return Boolean(next);
  };

  const alert = actionError ? <p className={styles.error} role="alert">{actionError}</p> : null;
  const setTabs = sheet.sets.map((item) => ({
    id: item.id,
    label: item.name,
    count: sheet.questions.filter((q) => q.set_id === item.id).length,
  }));

  const drawerContent = (() => {
    if (!drawer) return null;
    if (drawer.kind === "question") {
      const question = drawer.questionId ? questionById.get(drawer.questionId) : undefined;
      return (
        <Drawer size="md" eyebrow="GEO question" label={question ? "Edit question" : "Add question"} onClose={closeDrawer} title={question ? "Edit question" : "New question"}>
          <div className={styles.drawerBody}>
            {alert}
            <QuestionForm
              key={question?.id ?? "new"}
              question={question}
              sets={sheet.sets}
              defaultSetId={question?.set_id ?? activeSetId}
              saving={saving}
              onSave={(input) => saveQuestion(question?.id, input)}
              onRemove={question ? () => removeQuestion(question.id) : undefined}
            />
          </div>
        </Drawer>
      );
    }
    if (drawer.kind === "capture") {
      const question = questionById.get(drawer.questionId);
      const engine = engineById.get(drawer.engineId);
      const cell = cellMap.get(cellKey(drawer.questionId, drawer.engineId)) ?? null;
      if (!question || !engine) return null;
      const next = nextPendingCell(sheet, question.set_id, { questionId: question.id, engineId: engine.id });
      return (
        <Drawer
          size="md"
          eyebrow={`${setById.get(question.set_id)?.name ?? activeSet?.name ?? "Sheet"} · ${engine.label}`}
          label="Capture answer"
          onClose={closeDrawer}
          title={question.text}
        >
          <div className={styles.drawerBody}>
            {alert}
            <CaptureForm
              key={`${cellKey(question.id, engine.id)}:${cell?.observation?.updated_at ?? ""}`}
              engine={engine}
              questionText={question.text}
              observation={cell?.observation ?? null}
              hasNext={Boolean(next)}
              saving={saving}
              onSave={(input, advance) => saveCapture(question.id, engine.id, input, advance)}
              onClear={cell?.observation ? () => clearCapture(question.id, engine.id) : undefined}
            />
          </div>
        </Drawer>
      );
    }
    return (
      <Drawer size="md" eyebrow="Sheet settings" label="Sheet settings" onClose={closeDrawer} title="AI targets & grounding">
        <div className={styles.drawerBody}>
          {alert}
          <SheetSettings
            sheet={sheet}
            saving={saving}
            onAddEngine={async (input) => Boolean(await run(() => createGeoEngine(projectId, input, sheet.revision)))}
            onUpdateEngine={async (engineId, patch) => Boolean(await run(() => updateGeoEngine(projectId, engineId, patch, sheet.revision)))}
            onRemoveEngine={async (engineId) => Boolean(await run(() => deleteGeoEngine(projectId, engineId, sheet.revision)))}
            onSaveGrounding={async (patch) => {
              const next = await run(() => saveGeoGrounding(projectId, patch, sheet.revision));
              if (next) closeDrawer();
              return Boolean(next);
            }}
          />
        </div>
      </Drawer>
    );
  })();

  return (
    <section className={styles.page} aria-labelledby="geo-heading" aria-busy={loading}>
      <h1 id="geo-heading" className="srOnly">GEO questions</h1>
      <WorkbenchFrame
        busy={saving || loading}
        above={error ? <p className={styles.error} role="alert">{error}</p> : alert}
        bar={
          <>
            <div className={styles.dockLeft}>
              <div className={styles.tabsScroll}>
                <WorkbenchTabs label="Question sets" value={activeSetId} items={setTabs} onChange={setSelectedSetId} />
              </div>
              <GhostPopover label="Manage question sets" align="start" trigger={<Layers aria-hidden="true" size={14} />} panelClassName={styles.setsPanel}>
                <SetsPopover
                  sheet={sheet}
                  activeSetId={activeSetId}
                  onSelect={setSelectedSetId}
                  onAdd={addSet}
                  onUpdate={async (setId, patch) => Boolean(await run(() => updateGeoSet(projectId, setId, patch, sheet.revision)))}
                  onMove={(setId, delta) => void moveSet(setId, delta)}
                  onRemove={removeSet}
                  saving={saving}
                />
              </GhostPopover>
            </div>
            <div className={chrome.right}>
              <div className={chrome.scope} role="group" aria-label="GEO view">
                <button type="button" className={chrome.scopeButton} data-active={view === "sheet" ? "true" : undefined} aria-pressed={view === "sheet"} onClick={() => setView("sheet")}>Sheet</button>
                <button type="button" className={chrome.scopeButton} data-active={view === "metrics" ? "true" : undefined} aria-pressed={view === "metrics"} onClick={() => setView("metrics")}>Metrics</button>
              </div>
              {view === "metrics" && sheet.sets.length > 1 ? (
                <div className={chrome.scope} role="group" aria-label="Metrics scope">
                  <button type="button" className={chrome.scopeButton} data-active={metricsScope === "set" ? "true" : undefined} aria-pressed={metricsScope === "set"} onClick={() => setMetricsScope("set")}>Active set</button>
                  <button type="button" className={chrome.scopeButton} data-active={metricsScope === "all" ? "true" : undefined} aria-pressed={metricsScope === "all"} onClick={() => setMetricsScope("all")}>All sets</button>
                </div>
              ) : null}
              {view === "sheet" ? <ExpandingSearch label="Search questions" value={query} onChange={setQuery} placeholder="Question, family or note" /> : null}
              <Button type="button" variant="outline" size="sm" className="h-7 gap-1 px-2.5 text-[11px]" onClick={() => openDrawer({ kind: "question" })}>
                <Plus aria-hidden="true" size={13} />
                Question
              </Button>
              <GhostIconButton label="Sheet settings" onClick={() => openDrawer({ kind: "settings" })}>
                <Settings2 aria-hidden="true" size={15} />
              </GhostIconButton>
              <HelpTooltip label="GEO question sheet" align="right">
                Ask each base question verbatim in an anonymous session and paste what each AI engine returns. Unobserved cells stay Not observed (never zero); changes save to strategy/geo-questions.json.
              </HelpTooltip>
            </div>
          </>
        }
        footer={
          <>
            <div className={chrome.footerLeft}>
              <StatusPill value={`${Math.round(setCoverage * 100)}% observed`} tone={setObserved ? "info" : "neutral"} />
              <span className={chrome.metric}><b>{setObserved}</b>/{setTotalCells} cells</span>
              <span className={chrome.metric}>
                <b>{setAnswered}</b> answered
                {setBlocked ? <> · <b>{setBlocked}</b> blocked</> : null}
                {setNoAnswer ? <> · <b>{setNoAnswer}</b> no answer</> : null}
              </span>
              <span className={chrome.metricSeparator}>·</span>
              <button type="button" className={chrome.metric} onClick={() => openDrawer({ kind: "settings" })}>
                {sheet.grounding.brand || "Set grounding"}
                {sheet.grounding.market ? ` · ${sheet.grounding.market}` : ""}
              </button>
            </div>
            {firstPending ? (
              <Button type="button" variant="ghost" size="sm" className="h-6 px-2 text-[11px] text-primary-dark" onClick={() => openDrawer({ kind: "capture", ...firstPending })}>
                Capture next ({pendingInSetCount}) →
              </Button>
            ) : setTotalCells > 0 ? (
              <span className={chrome.metric}>All observed</span>
            ) : null}
          </>
        }
      >
        {view === "metrics" ? (
          <MetricsPanel metrics={metrics} loading={metricsLoading} error={metricsError} onOpenSettings={() => openDrawer({ kind: "settings" })} />
        ) : (
        <div className={styles.tableScroll}>
          {!setQuestions.length ? (
            <div className={chrome.emptyState}>
              <strong>{activeSet ? `No questions in “${activeSet.name}” yet.` : "No base questions yet."}</strong>
              <span>Add a base question to start comparing AI answers across targets.</span>
              <Button type="button" size="sm" onClick={() => openDrawer({ kind: "question" })}>Add question</Button>
            </div>
          ) : !filteredQuestions.length ? (
            <div className={chrome.emptyState}>
              <strong>No questions match “{query.trim()}”.</strong>
              <Button type="button" variant="ghost" size="sm" onClick={() => setQuery("")}>Clear search</Button>
            </div>
          ) : (
            <table className={styles.sheetTable}>
              <thead>
                <tr>
                  <th className={styles.questionHead}>Question</th>
                  {sheet.engines.length ? sheet.engines.map((engine) => (
                    <th key={engine.id} className={styles.engineHead}>
                      <span>{engine.label}</span>
                      {engine.url ? (
                        <a href={engine.url} target="_blank" rel="noreferrer" aria-label={`Open ${engine.label}`} title={engine.url}>
                          <ExternalLink aria-hidden="true" size={11} />
                        </a>
                      ) : null}
                    </th>
                  )) : <th className={styles.engineHead}>AI targets</th>}
                </tr>
              </thead>
              <tbody>
                {filteredQuestions.map((question) => {
                  const orderIndex = setQuestions.findIndex((item) => item.id === question.id);
                  const observed = sheet.engines.filter((engine) => cellMap.get(cellKey(question.id, engine.id))?.observation).length;
                  return (
                    <tr key={question.id}>
                      <td className={styles.questionCell}>
                        <button type="button" className={styles.questionText} onClick={() => openDrawer({ kind: "question", questionId: question.id })}>
                          {question.text}
                        </button>
                        <div className={styles.questionMeta}>
                          {question.family ? <span className={styles.muted}>{question.family}</span> : null}
                          {question.branded ? <StatusPill value="branded" tone="warning" /> : null}
                          <span className={styles.muted}>{observed}/{sheet.engines.length}</span>
                          <span className={styles.rowActions}>
                            <button type="button" aria-label="Move question up" disabled={orderIndex <= 0 || saving} onClick={() => void moveQuestion(question.id, -1)}><ArrowUp aria-hidden="true" size={12} /></button>
                            <button type="button" aria-label="Move question down" disabled={orderIndex >= setQuestions.length - 1 || saving} onClick={() => void moveQuestion(question.id, 1)}><ArrowDown aria-hidden="true" size={12} /></button>
                          </span>
                        </div>
                      </td>
                      {sheet.engines.length ? sheet.engines.map((engine) => {
                        const cell = cellMap.get(cellKey(question.id, engine.id)) ?? null;
                        const observation = cell?.observation ?? null;
                        const status = cell?.status ?? "not_observed";
                        const nonAnonymous = observation ? !observation.capture.anonymous || !observation.capture.logged_out : false;
                        const hasSignals = observation ? SIGNAL_LABELS.some(({ key }) => observation.signals[key] !== null && observation.signals[key] !== undefined) : false;
                        return (
                          <td key={engine.id} className={styles.cellCell}>
                            <button
                              type="button"
                              className={cn(styles.cell, !observation && styles.cellEmpty)}
                              aria-label={`${question.text} — ${engine.label}: ${STATUS_LABELS[status]}`}
                              onClick={() => openDrawer({ kind: "capture", questionId: question.id, engineId: engine.id })}
                            >
                              {!observation ? (
                                <span className={styles.notObserved}>Not observed</span>
                              ) : (
                                <>
                                  <span className={styles.cellTop}>
                                    <StatusPill value={status} tone={statusTone(status)} />
                                    <small>{observation.captured_at.slice(0, 10)}</small>
                                  </span>
                                  {observation.answer ? <span className={styles.cellAnswer}>{snippet(observation.answer)}</span> : observation.note ? <span className={styles.cellAnswer}>{snippet(observation.note)}</span> : null}
                                  {hasSignals || observation.citations.length > 0 || nonAnonymous ? (
                                    <span className={styles.cellMeta}>
                                      {SIGNAL_LABELS.map(({ key, short, label }) => {
                                        const value = observation.signals[key];
                                        if (value === null || value === undefined) return null;
                                        return (
                                          <span key={key} className={cn(styles.signal, value ? styles.signalOn : styles.signalOff)} title={`${label}: ${value ? "yes" : "no"}`}>
                                            {short}
                                          </span>
                                        );
                                      })}
                                      {observation.citations.length ? <span className={styles.citationCount}>{observation.citations.length} cited</span> : null}
                                      {nonAnonymous ? <StatusPill value="signed-in" tone="warning" /> : null}
                                    </span>
                                  ) : null}
                                </>
                              )}
                            </button>
                          </td>
                        );
                      }) : (
                        <td className={styles.cellCell}>
                          <button type="button" className={styles.cell} onClick={() => openDrawer({ kind: "settings" })}>
                            <span className={styles.notObserved}>Add an AI target</span>
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
        )}
      </WorkbenchFrame>
      {drawerContent}
    </section>
  );
}

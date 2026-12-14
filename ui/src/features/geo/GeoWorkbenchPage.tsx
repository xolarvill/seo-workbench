import {
  ArrowDown,
  ArrowUp,
  Check,
  ClipboardPaste,
  Copy,
  ExternalLink,
  Layers,
  Pencil,
  Plus,
  Settings2,
  Sparkles,
  Target,
  Trash2,
} from "lucide-react";
import { useState, type FormEvent } from "react";

import {
  createGeoEngine,
  createGeoQuestion,
  createGeoSet,
  deleteGeoEngine,
  deleteGeoObservation,
  deleteGeoQuestion,
  deleteGeoSet,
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
  GeoObservationInput,
  GeoObservationStatus,
  GeoQuestion,
  GeoSet,
  GeoSheetView,
  GeoSignals,
} from "../../api/types";
import { Drawer } from "../../components/Drawer";
import { HelpTooltip } from "../../components/HelpTooltip";
import { StatusPill, type StatusTone } from "../../components/StatusPill";
import { ExpandingSearch, GhostPopover, WorkbenchFrame, chrome } from "../../components/WorkbenchChrome";
import { useViewData } from "../../hooks/useWorkbenchData";
import { cn } from "../../lib/utils";
import styles from "./GeoWorkbenchPage.module.css";

export type GeoSection = "sheet" | "gather";

type Props = { projectId: string; refreshKey: number; section: GeoSection };

type DrawerState =
  | { kind: "question"; questionId?: string }
  | { kind: "capture"; questionId: string; engineId: string }
  | { kind: "engines" }
  | { kind: "grounding" }
  | null;

const EMPTY_PARAMS: Record<string, never> = {};
const FAMILY_SUGGESTIONS = ["Category", "Problem", "Comparison", "Price/Fit"];

const STATUS_LABELS: Record<string, string> = {
  not_observed: "Not observed",
  answered: "Answered",
  no_answer: "No answer",
  blocked: "Blocked",
};

const SIGNAL_LABELS: Array<{ key: keyof GeoSignals; short: string; label: string }> = [
  { key: "mentioned", short: "M", label: "Brand mentioned" },
  { key: "recommended", short: "R", label: "Brand recommended" },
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

function formatDate(value?: string | null) {
  if (!value) return "";
  return value.slice(0, 10);
}

function snippet(text: string, limit = 140) {
  const collapsed = text.replace(/\s+/g, " ").trim();
  return collapsed.length > limit ? `${collapsed.slice(0, limit - 1)}…` : collapsed;
}

function triState(value: boolean | null | undefined) {
  return value === true ? "yes" : value === false ? "no" : "";
}

function parseTriState(value: string): boolean | null {
  return value === "yes" ? true : value === "no" ? false : null;
}

function signalChips(signals?: GeoSignals) {
  if (!signals) return null;
  return SIGNAL_LABELS.map(({ key, short, label }) => {
    const value = signals[key];
    if (value === null || value === undefined) return null;
    return (
      <span
        key={key}
        className={cn(styles.signal, value ? styles.signalOn : styles.signalOff)}
        title={`${label}: ${value ? "yes" : "no"}`}
        aria-label={`${label}: ${value ? "yes" : "no"}`}
      >
        {short}
      </span>
    );
  });
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function CaptureForm({
  engine,
  observation,
  onClear,
  onSave,
  saving,
}: {
  engine: GeoEngine;
  observation: GeoCell["observation"];
  onClear?: () => Promise<boolean>;
  onSave: (input: GeoObservationInput) => Promise<boolean>;
  saving: boolean;
}) {
  const [status, setStatus] = useState<GeoObservationStatus>(observation?.status ?? "answered");
  const [answer, setAnswer] = useState(observation?.answer ?? "");
  const [citations, setCitations] = useState((observation?.citations ?? []).join("\n"));
  const [capturedAt, setCapturedAt] = useState(observation?.captured_at?.slice(0, 10) ?? new Date().toISOString().slice(0, 10));
  const [mentioned, setMentioned] = useState(triState(observation?.signals?.mentioned));
  const [recommended, setRecommended] = useState(triState(observation?.signals?.recommended));
  const [cited, setCited] = useState(triState(observation?.signals?.cited));
  const [anonymous, setAnonymous] = useState(observation ? observation.capture.anonymous : engine.anonymous_default);
  const [loggedOut, setLoggedOut] = useState(observation ? observation.capture.logged_out : engine.anonymous_default);
  const [session, setSession] = useState(observation?.capture.session ?? "");
  const [captureNote, setCaptureNote] = useState(observation?.capture.note ?? "");
  const [note, setNote] = useState(observation?.note ?? "");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    await onSave({
      status,
      answer,
      citations: citations.split(/\r?\n/).map((line) => line.trim()).filter(Boolean),
      signals: { mentioned: parseTriState(mentioned), recommended: parseTriState(recommended), cited: parseTriState(cited) },
      capture: { anonymous, logged_out: loggedOut, session, note: captureNote },
      captured_at: capturedAt,
      note,
    });
  };

  return (
    <form className={styles.form} onSubmit={submit}>
      <p className={styles.captureHint}>
        Ask in a private/incognito window with no account signed in, then paste the answer here. The workbench never sends the question to an AI engine.
      </p>
      {!anonymous || !loggedOut ? (
        <p className={styles.captureWarning} role="note">This capture is recorded as not fully anonymous. That is kept truthful rather than hidden.</p>
      ) : null}
      <div className={styles.fieldGrid}>
        <label className={styles.field}>
          <span>Status</span>
          <select aria-label="Status" value={status} onChange={(event) => setStatus(event.target.value as GeoObservationStatus)}>
            <option value="answered">Answered</option>
            <option value="no_answer">No answer</option>
            <option value="blocked">Blocked (login / challenge)</option>
          </select>
        </label>
        <label className={styles.field}>
          <span>Captured at</span>
          <input aria-label="Captured at" type="date" value={capturedAt} onChange={(event) => setCapturedAt(event.target.value)} />
        </label>
      </div>
      <label className={styles.field}>
        <span>Answer text</span>
        <textarea aria-label="Answer text" rows={7} value={answer} placeholder="Paste the engine's answer as returned." onChange={(event) => setAnswer(event.target.value)} />
      </label>
      <label className={styles.field}>
        <span>Citations — one per line</span>
        <textarea aria-label="Citations" rows={3} value={citations} placeholder="https://example.com/source" onChange={(event) => setCitations(event.target.value)} />
      </label>
      <fieldset className={styles.signalsFieldset}>
        <legend>Signals</legend>
        <div className={styles.fieldGrid3}>
          <label className={styles.field}>
            <span>Mentioned</span>
            <select aria-label="Mentioned" value={mentioned} onChange={(event) => setMentioned(event.target.value)}>
              <option value="">Unassessed</option>
              <option value="yes">Yes</option>
              <option value="no">No</option>
            </select>
          </label>
          <label className={styles.field}>
            <span>Recommended</span>
            <select aria-label="Recommended" value={recommended} onChange={(event) => setRecommended(event.target.value)}>
              <option value="">Unassessed</option>
              <option value="yes">Yes</option>
              <option value="no">No</option>
            </select>
          </label>
          <label className={styles.field}>
            <span>Owned site cited</span>
            <select aria-label="Cited" value={cited} onChange={(event) => setCited(event.target.value)}>
              <option value="">Unassessed</option>
              <option value="yes">Yes</option>
              <option value="no">No</option>
            </select>
          </label>
        </div>
      </fieldset>
      <fieldset className={styles.signalsFieldset}>
        <legend>Capture conditions</legend>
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
            <span>Session condition</span>
            <input aria-label="Session condition" value={session} placeholder="e.g. incognito desktop" onChange={(event) => setSession(event.target.value)} />
          </label>
          <label className={styles.field}>
            <span>Capture note</span>
            <input aria-label="Capture note" value={captureNote} placeholder="Model picker, date, locale…" onChange={(event) => setCaptureNote(event.target.value)} />
          </label>
        </div>
      </fieldset>
      <label className={styles.field}>
        <span>Cell note</span>
        <textarea aria-label="Cell note" rows={2} value={note} placeholder="What matters about this answer." onChange={(event) => setNote(event.target.value)} />
      </label>
      <div className={styles.formActions}>
        {onClear && observation ? (
          <button type="button" className={styles.dangerButton} disabled={saving} onClick={() => void onClear()}>Clear cell</button>
        ) : null}
        <button type="submit" className={styles.primaryButton} disabled={saving}>{saving ? "Saving…" : "Save capture"}</button>
      </div>
    </form>
  );
}

function QuestionForm({
  question,
  sets,
  defaultSetId,
  onRemove,
  onSave,
  saving,
}: {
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
        <textarea aria-label="Question text" rows={4} value={text} placeholder="What would a buyer ask an AI assistant?" onChange={(event) => setText(event.target.value)} />
      </label>
      <div className={styles.fieldGrid3}>
        <label className={styles.field}>
          <span>Set</span>
          <select aria-label="Question set" value={setId} onChange={(event) => setSetId(event.target.value)}>
            {sets.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <label className={styles.field}>
          <span>Family (loose)</span>
          <input aria-label="Question family" list="geo-family-suggestions" value={family} placeholder="Category, Problem, Comparison, Price/Fit…" onChange={(event) => setFamily(event.target.value)} />
          <datalist id="geo-family-suggestions">
            {FAMILY_SUGGESTIONS.map((item) => <option key={item} value={item} />)}
          </datalist>
        </label>
        <div className={styles.field}>
          <span>Intent</span>
          <label className={styles.checkField}>
            <input type="checkbox" aria-label="Branded question" checked={branded} onChange={(event) => setBranded(event.target.checked)} />
            Branded accuracy check
          </label>
        </div>
      </div>
      <label className={styles.field}>
        <span>Note</span>
        <textarea aria-label="Question note" rows={2} value={note} placeholder="Why this question is in the set." onChange={(event) => setNote(event.target.value)} />
      </label>
      <div className={styles.formActions}>
        {question && onRemove ? (
          confirmRemove ? (
            <>
              <span className={styles.confirmText}>Removes its answer cells too.</span>
              <button type="button" className={styles.softButton} onClick={() => setConfirmRemove(false)}>Cancel</button>
              <button type="button" className={styles.dangerButton} disabled={saving} onClick={() => void onRemove()}>Confirm remove question</button>
            </>
          ) : (
            <button type="button" className={styles.dangerButton} disabled={saving} onClick={() => setConfirmRemove(true)}>Remove question</button>
          )
        ) : null}
        <button type="submit" className={styles.primaryButton} disabled={saving || !text.trim() || !setId}>{saving ? "Saving…" : question ? "Save question" : "Add question"}</button>
      </div>
    </form>
  );
}

function EngineRow({
  engine,
  observedCount,
  onRemove,
  onUpdate,
  saving,
}: {
  engine: GeoEngine;
  observedCount: number;
  onRemove: () => Promise<boolean>;
  onUpdate: (patch: { label: string; url: string; anonymous_default: boolean }) => Promise<boolean>;
  saving: boolean;
}) {
  const [label, setLabel] = useState(engine.label);
  const [url, setUrl] = useState(engine.url);
  const [anonymousDefault, setAnonymousDefault] = useState(engine.anonymous_default);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const dirty = label !== engine.label || url !== engine.url || anonymousDefault !== engine.anonymous_default;

  return (
    <div className={styles.engineRow}>
      <div className={styles.engineFields}>
        <label className={styles.field}>
          <span>Label</span>
          <input aria-label={`Label for ${engine.label}`} value={label} onChange={(event) => setLabel(event.target.value)} />
        </label>
        <label className={styles.field}>
          <span>URL (optional)</span>
          <input aria-label={`URL for ${engine.label}`} value={url} placeholder="https://…" onChange={(event) => setUrl(event.target.value)} />
        </label>
      </div>
      <div className={styles.engineActions}>
        <label className={styles.checkField}>
          <input type="checkbox" aria-label={`Anonymous default for ${engine.label}`} checked={anonymousDefault} onChange={(event) => setAnonymousDefault(event.target.checked)} />
          Anonymous default
        </label>
        <button type="button" className={styles.softButton} disabled={saving || !dirty || !label.trim()} onClick={() => void onUpdate({ label, url, anonymous_default: anonymousDefault })}>Save target</button>
        {confirmRemove ? (
          <>
            <span className={styles.confirmText}>{observedCount ? `Removes ${observedCount} captured cell${observedCount === 1 ? "" : "s"}.` : "Removes this column."}</span>
            <button type="button" className={styles.dangerButton} disabled={saving} onClick={() => void onRemove()}>Confirm remove</button>
            <button type="button" className={styles.softButton} onClick={() => setConfirmRemove(false)}>Cancel</button>
          </>
        ) : (
          <button type="button" className={styles.dangerButton} disabled={saving} onClick={() => setConfirmRemove(true)}>Remove target</button>
        )}
      </div>
    </div>
  );
}

function SetRow({
  questionSet,
  questionCount,
  active,
  canRemove,
  index,
  total,
  onMove,
  onSelect,
  onRemove,
  onUpdate,
  saving,
}: {
  questionSet: GeoSet;
  questionCount: number;
  active: boolean;
  canRemove: boolean;
  index: number;
  total: number;
  onMove: (delta: number) => void;
  onSelect: () => void;
  onRemove: () => Promise<boolean>;
  onUpdate: (patch: { name: string; note: string }) => Promise<boolean>;
  saving: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(questionSet.name);
  const [note, setNote] = useState(questionSet.note);
  const [confirmRemove, setConfirmRemove] = useState(false);

  const beginEdit = () => {
    setName(questionSet.name);
    setNote(questionSet.note);
    setConfirmRemove(false);
    setEditing(true);
  };
  const cancelEdit = () => {
    setName(questionSet.name);
    setNote(questionSet.note);
    setEditing(false);
  };
  const submitEdit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    const ok = await onUpdate({ name, note });
    if (ok) setEditing(false);
  };
  const submitRemove = async () => {
    const ok = await onRemove();
    if (ok) setConfirmRemove(false);
  };

  return (
    <div className={cn(styles.setRow, active && styles.setRowActive)}>
      {editing ? (
        <form className={styles.setEditForm} onSubmit={submitEdit}>
          <label className={styles.field}>
            <span>Name</span>
            <input aria-label={`Set name for ${questionSet.name}`} value={name} onChange={(event) => setName(event.target.value)} />
          </label>
          <label className={styles.field}>
            <span>Note</span>
            <input aria-label={`Set note for ${questionSet.name}`} value={note} placeholder="What this group of questions is for" onChange={(event) => setNote(event.target.value)} />
          </label>
          <div className={styles.setFormActions}>
            <button type="button" className={styles.softButton} onClick={cancelEdit}>Cancel</button>
            <button type="submit" className={styles.primaryButton} aria-label={`Save set ${questionSet.name}`} disabled={saving || !name.trim()}>Save set</button>
          </div>
        </form>
      ) : (
        <>
          <div className={styles.setInfo}>
            <button
              type="button"
              className={styles.setNameButton}
              aria-label={`Use set ${questionSet.name}`}
              aria-current={active ? "true" : undefined}
              title={active ? "Active set" : "Switch to this set"}
              onClick={onSelect}
            >
              {active ? <Check aria-hidden="true" size={13} /> : <span className={styles.setDot} aria-hidden="true" />}
              <span>{questionSet.name}</span>
            </button>
            <span className={styles.setMeta}>
              {questionCount} question{questionCount === 1 ? "" : "s"}
              {questionSet.note ? ` · ${questionSet.note}` : ""}
            </span>
          </div>
          <div className={styles.setRowActions}>
            {active ? <StatusPill value="active" tone="info" /> : null}
            <button
              type="button"
              className={styles.iconButtonSmall}
              aria-label={`Move set ${questionSet.name} up`}
              title="Move set up"
              disabled={saving || index <= 0}
              onClick={() => onMove(-1)}
            >
              <ArrowUp aria-hidden="true" size={12} />
            </button>
            <button
              type="button"
              className={styles.iconButtonSmall}
              aria-label={`Move set ${questionSet.name} down`}
              title="Move set down"
              disabled={saving || index >= total - 1}
              onClick={() => onMove(1)}
            >
              <ArrowDown aria-hidden="true" size={12} />
            </button>
            <button type="button" className={styles.iconButtonSmall} aria-label={`Rename set ${questionSet.name}`} title="Rename set" onClick={beginEdit}>
              <Pencil aria-hidden="true" size={12} />
            </button>
            <button
              type="button"
              className={cn(styles.iconButtonSmall, styles.dangerIcon)}
              aria-label={`Delete set ${questionSet.name}`}
              title={canRemove ? "Delete set" : "A sheet must keep at least one set"}
              disabled={!canRemove}
              onClick={() => { setEditing(false); setConfirmRemove(true); }}
            >
              <Trash2 aria-hidden="true" size={12} />
            </button>
          </div>
        </>
      )}
      {confirmRemove ? (
        <div className={styles.setConfirm}>
          <span className={styles.confirmText}>
            Deletes {questionCount} question{questionCount === 1 ? "" : "s"} and their answer cells.
          </span>
          <div className={styles.setFormActions}>
            <button type="button" className={styles.softButton} onClick={() => setConfirmRemove(false)}>Cancel</button>
            <button type="button" className={styles.dangerButton} aria-label={`Confirm delete set ${questionSet.name}`} disabled={saving} onClick={() => void submitRemove()}>Delete set</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function SetsManager({
  sheet,
  activeSetId,
  onSelect,
  onAdd,
  onUpdate,
  onMove,
  onRemove,
  saving,
}: {
  sheet: GeoSheetView;
  activeSetId: string;
  onSelect: (setId: string) => void;
  onAdd: (input: { name: string; note: string }) => Promise<boolean>;
  onUpdate: (setId: string, patch: { name: string; note: string }) => Promise<boolean>;
  onMove: (setId: string, delta: number) => void;
  onRemove: (setId: string) => Promise<boolean>;
  saving: boolean;
}) {
  const [newName, setNewName] = useState("");
  const [newNote, setNewNote] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!newName.trim()) return;
    const ok = await onAdd({ name: newName, note: newNote });
    if (ok) { setNewName(""); setNewNote(""); }
  };

  return (
    <div className={styles.setsManager}>
      <div className={styles.setsPanelHead}>
        <strong>Question sets</strong>
        <small>{sheet.sets.length} set{sheet.sets.length === 1 ? "" : "s"} · one group of questions each</small>
      </div>
      <div className={styles.setList}>
        {sheet.sets.map((questionSet, index) => (
          <SetRow
            key={`${questionSet.id}:${questionSet.updated_at ?? ""}`}
            questionSet={questionSet}
            questionCount={sheet.questions.filter((question) => question.set_id === questionSet.id).length}
            active={questionSet.id === activeSetId}
            canRemove={sheet.sets.length > 1}
            index={index}
            total={sheet.sets.length}
            onMove={(delta) => onMove(questionSet.id, delta)}
            onSelect={() => onSelect(questionSet.id)}
            onUpdate={(patch) => onUpdate(questionSet.id, patch)}
            onRemove={() => onRemove(questionSet.id)}
            saving={saving}
          />
        ))}
      </div>
      <form className={cn(styles.addRowForm, styles.setsAddForm)} onSubmit={submit}>
        <span className={styles.formSectionLabel}>Add question set</span>
        <div className={styles.fieldGrid}>
          <label className={styles.field}>
            <span>Name</span>
            <input aria-label="New set name" value={newName} placeholder="e.g. Branded accuracy" onChange={(event) => setNewName(event.target.value)} />
          </label>
          <label className={styles.field}>
            <span>Note</span>
            <input aria-label="New set note" value={newNote} placeholder="Optional scope note" onChange={(event) => setNewNote(event.target.value)} />
          </label>
        </div>
        <div className={styles.formActions}>
          <button type="submit" className={styles.primaryButton} disabled={saving || !newName.trim()}>Add set</button>
        </div>
      </form>
      <p className={styles.setsHint}>AI targets, grounding, and answer cells stay sheet-wide so sets remain comparable.</p>
    </div>
  );
}

function EnginesForm({
  sheet,
  onAdd,
  onRemove,
  onUpdate,
  saving,
}: {
  sheet: GeoSheetView;
  onAdd: (input: { label: string; url: string }) => Promise<boolean>;
  onRemove: (engineId: string) => Promise<boolean>;
  onUpdate: (engineId: string, patch: { label: string; url: string; anonymous_default: boolean }) => Promise<boolean>;
  saving: boolean;
}) {
  const [newLabel, setNewLabel] = useState("");
  const [newUrl, setNewUrl] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!newLabel.trim()) return;
    const ok = await onAdd({ label: newLabel, url: newUrl });
    if (ok) { setNewLabel(""); setNewUrl(""); }
  };

  return (
    <div className={styles.drawerBody}>
      <p className={styles.captureHint}>Columns are whatever AI engines you ask. URLs are convenience links opened by hand; the workbench never automates them.</p>
      <div className={styles.engineList}>
        {sheet.engines.map((engine) => (
          <EngineRow
            key={`${engine.id}:${engine.updated_at ?? ""}`}
            engine={engine}
            observedCount={sheet.observations.filter((item) => item.engine_id === engine.id).length}
            onRemove={() => onRemove(engine.id)}
            onUpdate={(patch) => onUpdate(engine.id, patch)}
            saving={saving}
          />
        ))}
        {!sheet.engines.length ? <p className={styles.emptyInline}>No AI targets yet. Add one below.</p> : null}
      </div>
      <form className={styles.addRowForm} onSubmit={submit}>
        <span className={styles.formSectionLabel}>Add AI target</span>
        <div className={styles.fieldGrid}>
          <label className={styles.field}>
            <span>Label</span>
            <input aria-label="New AI target" value={newLabel} placeholder="e.g. Grok" onChange={(event) => setNewLabel(event.target.value)} />
          </label>
          <label className={styles.field}>
            <span>URL (optional)</span>
            <input aria-label="New AI target URL" value={newUrl} placeholder="https://…" onChange={(event) => setNewUrl(event.target.value)} />
          </label>
        </div>
        <div className={styles.formActions}>
          <button type="submit" className={styles.primaryButton} disabled={saving || !newLabel.trim()}>Add target</button>
        </div>
      </form>
    </div>
  );
}

function GroundingForm({
  grounding,
  onSave,
  saving,
}: {
  grounding: GeoGrounding;
  onSave: (patch: Partial<GeoGrounding>) => Promise<boolean>;
  saving: boolean;
}) {
  const [brand, setBrand] = useState(grounding.brand);
  const [site, setSite] = useState(grounding.site);
  const [market, setMarket] = useState(grounding.market);
  const [audience, setAudience] = useState(grounding.audience);
  const [aliases, setAliases] = useState(grounding.aliases.join("\n"));
  const [disambiguation, setDisambiguation] = useState(grounding.disambiguation.join("\n"));
  const [notes, setNotes] = useState(grounding.notes);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    await onSave({
      brand,
      site,
      market,
      audience,
      aliases: aliases.split(/\r?\n/).map((line) => line.trim()).filter(Boolean),
      disambiguation: disambiguation.split(/\r?\n/).map((line) => line.trim()).filter(Boolean),
      notes,
    });
  };

  return (
    <form className={styles.form} onSubmit={submit}>
      <p className={styles.captureHint}>Grounding frames the question set in project reality. Empty fields are unknown, not blocking.</p>
      <div className={styles.fieldGrid}>
        <label className={styles.field}>
          <span>Brand</span>
          <input aria-label="Grounding brand" value={brand} onChange={(event) => setBrand(event.target.value)} />
        </label>
        <label className={styles.field}>
          <span>Site URL</span>
          <input aria-label="Grounding site" value={site} onChange={(event) => setSite(event.target.value)} />
        </label>
        <label className={styles.field}>
          <span>Market</span>
          <input aria-label="Grounding market" value={market} placeholder="Region + language" onChange={(event) => setMarket(event.target.value)} />
        </label>
        <label className={styles.field}>
          <span>Audience</span>
          <input aria-label="Grounding audience" value={audience} placeholder="Who is asking and why" onChange={(event) => setAudience(event.target.value)} />
        </label>
      </div>
      <label className={styles.field}>
        <span>Brand aliases — one per line</span>
        <textarea aria-label="Grounding aliases" rows={2} value={aliases} onChange={(event) => setAliases(event.target.value)} />
      </label>
      <label className={styles.field}>
        <span>Disambiguation terms — one per line</span>
        <textarea aria-label="Grounding disambiguation" rows={2} value={disambiguation} onChange={(event) => setDisambiguation(event.target.value)} />
      </label>
      <label className={styles.field}>
        <span>Notes</span>
        <textarea aria-label="Grounding notes" rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} />
      </label>
      <div className={styles.formActions}>
        <button type="submit" className={styles.primaryButton} disabled={saving}>{saving ? "Saving…" : "Save grounding"}</button>
      </div>
    </form>
  );
}

export function GeoWorkbenchPage({ projectId, refreshKey, section }: Props) {
  const { data: sheet, error, loading, setData } = useViewData<GeoSheetView, Record<string, never>>(projectId, EMPTY_PARAMS, refreshKey, fetchGeoView);
  const [query, setQuery] = useState("");
  const [drawer, setDrawer] = useState<DrawerState>(null);
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [selectedSetId, setSelectedSetId] = useState("");
  const [gatherFilter, setGatherFilter] = useState<"pending" | "all">("pending");
  const [gatherEngine, setGatherEngine] = useState("");
  const [gatherSet, setGatherSet] = useState("");
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const openDrawer = (next: DrawerState) => { setActionError(null); setDrawer(next); };
  const closeDrawer = () => { setActionError(null); setDrawer(null); };

  const run = async (request: () => Promise<GeoSheetView>): Promise<boolean> => {
    setSaving(true);
    setActionError(null);
    try {
      const next = await request();
      setData(next);
      return true;
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : "The GEO sheet could not be updated.");
      return false;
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
  const summary = sheet.summary;

  const createQuestion = async (input: { text: string; family: string; branded: boolean; note: string; set_id: string }) => {
    const ok = await run(() => createGeoQuestion(projectId, input, sheet.revision));
    if (ok) closeDrawer();
    return ok;
  };
  const editQuestion = async (questionId: string, input: { text: string; family: string; branded: boolean; note: string; set_id: string }) => {
    const ok = await run(() => updateGeoQuestion(projectId, questionId, input, sheet.revision));
    if (ok) closeDrawer();
    return ok;
  };
  const removeQuestion = async (questionId: string) => {
    const ok = await run(() => deleteGeoQuestion(projectId, questionId, sheet.revision));
    if (ok) closeDrawer();
    return ok;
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
  const createSet = async (input: { name: string; note: string }) => {
    let createdId = "";
    const existing = new Set(sheet.sets.map((item) => item.id));
    const ok = await run(async () => {
      const next = await createGeoSet(projectId, input, sheet.revision);
      createdId = next.sets.find((item) => !existing.has(item.id))?.id ?? "";
      return next;
    });
    if (ok && createdId) setSelectedSetId(createdId);
    return ok;
  };
  const editSet = async (setId: string, patch: { name: string; note: string }) => run(() => updateGeoSet(projectId, setId, patch, sheet.revision));
  const moveSet = async (setId: string, delta: number) => {
    const ids = sheet.sets.map((item) => item.id);
    const index = ids.indexOf(setId);
    const target = index + delta;
    if (index < 0 || target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    await run(() => reorderGeoSets(projectId, ids, sheet.revision));
  };
  const removeSet = async (setId: string) => {
    let remainingId = "";
    const ok = await run(async () => {
      const next = await deleteGeoSet(projectId, setId, sheet.revision);
      remainingId = next.sets[0]?.id ?? "";
      return next;
    });
    if (ok && setId === activeSetId && remainingId) setSelectedSetId(remainingId);
    return ok;
  };
  const addEngine = async (input: { label: string; url: string }) => run(() => createGeoEngine(projectId, input, sheet.revision));
  const editEngine = async (engineId: string, patch: { label: string; url: string; anonymous_default: boolean }) => run(() => updateGeoEngine(projectId, engineId, patch, sheet.revision));
  const removeEngine = async (engineId: string) => run(() => deleteGeoEngine(projectId, engineId, sheet.revision));
  const saveGrounding = async (patch: Partial<GeoGrounding>) => {
    const ok = await run(() => saveGeoGrounding(projectId, patch, sheet.revision));
    if (ok) closeDrawer();
    return ok;
  };
  const saveCapture = async (questionId: string, engineId: string, input: GeoObservationInput) => {
    const ok = await run(() => saveGeoObservation(projectId, { ...input, question_id: questionId, engine_id: engineId }, sheet.revision));
    if (ok && drawer?.kind === "capture") closeDrawer();
    return ok;
  };
  const clearCapture = async (questionId: string, engineId: string) => {
    const ok = await run(() => deleteGeoObservation(projectId, questionId, engineId, sheet.revision));
    if (ok && drawer?.kind === "capture") closeDrawer();
    return ok;
  };

  const alert = actionError ? <p className={styles.error} role="alert">{actionError}</p> : null;

  const drawerContent = (() => {
    if (!drawer) return null;
    if (drawer.kind === "question") {
      const question = drawer.questionId ? questionById.get(drawer.questionId) : undefined;
      return (
        <Drawer
          eyebrow="GEO question"
          label={question ? "Edit question" : "Add question"}
          onClose={closeDrawer}
          title={question ? "Edit question" : "New question"}
        >
          <div className={styles.drawerBody}>
            {alert}
            <QuestionForm
              key={question?.id ?? "new"}
              question={question}
              sets={sheet.sets}
              defaultSetId={question?.set_id ?? activeSetId}
              saving={saving}
              onSave={(input) => (question ? editQuestion(question.id, input) : createQuestion(input))}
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
      return (
        <Drawer
          eyebrow={`${engine.label} · ${engine.anonymous_default ? "anonymous capture" : "signed-in default"}`}
          label="Capture answer"
          onClose={closeDrawer}
          title={question.text}
        >
          <div className={styles.drawerBody}>
            {alert}
            <CaptureForm
              key={cellKey(question.id, engine.id)}
              engine={engine}
              observation={cell?.observation ?? null}
              saving={saving}
              onSave={(input) => saveCapture(question.id, engine.id, input)}
              onClear={cell?.observation ? () => clearCapture(question.id, engine.id) : undefined}
            />
          </div>
        </Drawer>
      );
    }
    if (drawer.kind === "engines") {
      return (
        <Drawer eyebrow="Columns" label="AI targets" onClose={closeDrawer} title="AI targets">
          <div className={styles.drawerBody}>
            {alert}
            <EnginesForm
              sheet={sheet}
              saving={saving}
              onAdd={addEngine}
              onUpdate={editEngine}
              onRemove={removeEngine}
            />
          </div>
        </Drawer>
      );
    }
    return (
      <Drawer eyebrow="Scope" label="Grounding" onClose={closeDrawer} title="Grounding">
        <div className={styles.drawerBody}>
          {alert}
          <GroundingForm grounding={sheet.grounding} saving={saving} onSave={saveGrounding} />
        </div>
      </Drawer>
    );
  })();

  if (section === "gather") {
    const gatherSetQuestions = gatherSet
      ? sheet.questions.filter((question) => question.set_id === gatherSet)
      : sheet.questions;
    const gatherItems = gatherSetQuestions.flatMap((question) =>
      sheet.engines
        .filter((engine) => !gatherEngine || engine.id === gatherEngine)
        .map((engine) => {
          const cell = cellMap.get(cellKey(question.id, engine.id)) ?? null;
          return { key: cellKey(question.id, engine.id), question, engine, cell };
        }),
    );
    const visibleItems = gatherItems.filter((item) => gatherFilter === "all" || !item.cell?.observation);
    const active = visibleItems.find((item) => item.key === selectedKey) ?? visibleItems[0] ?? null;
    const pendingCount = gatherItems.filter((item) => !item.cell?.observation).length;

    const onCopyQuestion = async () => {
      if (!active) return;
      const ok = await copyText(active.question.text);
      if (ok) {
        setCopiedKey(active.key);
        window.setTimeout(() => setCopiedKey((current) => (current === active.key ? null : current)), 1600);
      }
    };

    return (
      <section className={styles.page} aria-labelledby="geo-heading">
        <h1 id="geo-heading" className="srOnly">GEO questions</h1>
        <WorkbenchFrame
          busy={saving || (loading && !sheet)}
          above={error ? <p className={styles.error} role="alert">{error}</p> : alert}
          bar={
            <>
              <div className={chrome.left}>
                <span className={chrome.barTitle}>Gather answers</span>
                <span className={chrome.divider} />
                <div className={chrome.summary}>
                  <span><b>{pendingCount}</b> pending</span>
                  <small>·</small>
                  <span><b>{summary.cells}</b> cells</span>
                  <small>·</small>
                  <span><b>{summary.questions}</b> questions</span>
                  <small>·</small>
                  <span><b>{summary.sets}</b> sets</span>
                </div>
              </div>
              <div className={chrome.right}>
                <label className={chrome.selectLabel}>
                  <span>Set</span>
                  <select className={chrome.ghostSelect} aria-label="Set filter" value={gatherSet} onChange={(event) => { setGatherSet(event.target.value); setSelectedKey(null); }}>
                    <option value="">All sets</option>
                    {sheet.sets.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                </label>
                <label className={chrome.selectLabel}>
                  <span>Engine</span>
                  <select className={chrome.ghostSelect} aria-label="Engine filter" value={gatherEngine} onChange={(event) => { setGatherEngine(event.target.value); setSelectedKey(null); }}>
                    <option value="">All targets</option>
                    {sheet.engines.map((engine) => <option key={engine.id} value={engine.id}>{engine.label}</option>)}
                  </select>
                </label>
                <label className={chrome.selectLabel}>
                  <span>Show</span>
                  <select className={chrome.ghostSelect} aria-label="Cell filter" value={gatherFilter} onChange={(event) => setGatherFilter(event.target.value as "pending" | "all")}>
                    <option value="pending">Pending</option>
                    <option value="all">All cells</option>
                  </select>
                </label>
                <HelpTooltip label="Anonymous capture">
                  Ask each question verbatim in a private/incognito window with no account signed in. Copy the question, open the target by hand, then paste the answer and citations here. Unobserved cells stay not observed—they are not zero.
                </HelpTooltip>
              </div>
            </>
          }
          footer={
            <>
              <div className={chrome.footerLeft}>
                <StatusPill value="manual captures" tone="neutral" />
                <span className={chrome.metric}><b>{summary.observed_cells}</b> of <b>{summary.cells}</b> observed</span>
                <span className={chrome.metricSeparator}>·</span>
                <span className={chrome.metric}>anonymous sessions only · nothing is sent automatically</span>
              </div>
              <div className={chrome.footerLeft}>
                <span className={chrome.metric}>{sheet.grounding.brand || "No grounding brand"}</span>
              </div>
            </>
          }
        >
          {!sheet.questions.length || !sheet.engines.length ? (
            <div className={styles.empty}>
              <Sparkles size={22} aria-hidden="true" />
              <strong>{!sheet.questions.length ? "Add a base question first." : "Add an AI target first."}</strong>
              <span>Gather mode walks the question × engine grid one cell at a time.</span>
              <button type="button" className={styles.primaryButton} onClick={() => openDrawer({ kind: !sheet.questions.length ? "question" : "engines" })}>
                {!sheet.questions.length ? "Add question" : "Manage AI targets"}
              </button>
            </div>
          ) : !visibleItems.length ? (
            <div className={styles.empty}>
              <ClipboardPaste size={22} aria-hidden="true" />
              <strong>{gatherSetQuestions.length ? "No pending cells in this view." : "This set has no questions yet."}</strong>
              <span>{gatherSetQuestions.length ? "Every cell in scope has a capture." : "Switch sets, or add a question from the Sheet view."}</span>
              {gatherSetQuestions.length ? <button type="button" className={styles.softButton} onClick={() => setGatherFilter("all")}>Show all cells</button> : null}
            </div>
          ) : (
            <div className={styles.gather}>
              <aside className={styles.queue} aria-label="Capture queue">
                {visibleItems.map((item) => {
                  const selected = active?.key === item.key;
                  const status = item.cell?.observation ? item.cell.status : "not_observed";
                  return (
                    <button
                      key={item.key}
                      type="button"
                      className={cn(styles.queueItem, selected && styles.queueItemActive)}
                      aria-pressed={selected}
                      onClick={() => setSelectedKey(item.key)}
                    >
                      <span className={styles.queueTop}>
                        <b>{item.engine.label}</b>
                        <small>{status === "not_observed" ? "pending" : STATUS_LABELS[status]}</small>
                      </span>
                      <span className={styles.queueQuestion}>{snippet(item.question.text, 120)}</span>
                      <span className={styles.muted}>{setById.get(item.question.set_id)?.name ?? ""}</span>
                    </button>
                  );
                })}
              </aside>
              <section className={styles.console} aria-label="Capture console">
                {active ? (
                  <>
                    <header className={styles.consoleHead}>
                      <div>
                        <span className={styles.eyebrow}>
                          {setById.get(active.question.set_id)?.name ?? "Unassigned set"} · {active.engine.label} · {active.engine.anonymous_default ? "anonymous default" : "signed-in default"}
                        </span>
                        <h3>{active.question.text}</h3>
                        <div className={styles.consoleMeta}>
                          {active.question.family ? <span className={styles.familyTag}>{active.question.family}</span> : null}
                          {active.question.branded ? <StatusPill value="branded" tone="warning" /> : null}
                        </div>
                      </div>
                      <div className={styles.consoleActions}>
                        <button type="button" className={styles.softButton} onClick={() => void onCopyQuestion()}>
                          <Copy aria-hidden="true" size={13} />
                          {copiedKey === active.key ? "Copied" : "Copy question"}
                        </button>
                        {active.engine.url ? (
                          <a className={styles.softButton} href={active.engine.url} target="_blank" rel="noreferrer">
                            Open {active.engine.label}
                            <ExternalLink aria-hidden="true" size={13} />
                          </a>
                        ) : null}
                      </div>
                    </header>
                    <CaptureForm
                      key={active.key}
                      engine={active.engine}
                      observation={active.cell?.observation ?? null}
                      saving={saving}
                      onSave={(input) => saveCapture(active.question.id, active.engine.id, input)}
                      onClear={active.cell?.observation ? () => clearCapture(active.question.id, active.engine.id) : undefined}
                    />
                  </>
                ) : null}
              </section>
            </div>
          )}
        </WorkbenchFrame>
        {drawerContent}
      </section>
    );
  }

  return (
    <section className={styles.page} aria-labelledby="geo-heading" aria-busy={loading}>
      <h1 id="geo-heading" className="srOnly">GEO questions</h1>
      <WorkbenchFrame
        busy={saving || loading}
        above={error ? <p className={styles.error} role="alert">{error}</p> : alert}
        bar={
          <>
            <div className={chrome.left}>
              <span className={chrome.barTitle}>GEO base questions</span>
              <span className={chrome.divider} />
              <div className={chrome.summary}>
                <span><b>{summary.sets}</b> sets</span>
                <small>·</small>
                <span><b>{summary.questions}</b> questions</span>
                <small>×</small>
                <span><b>{summary.engines}</b> AI targets</span>
                <small>·</small>
                <span><b>{summary.observed_cells}</b>/{summary.cells} cells observed</span>
              </div>
            </div>
            <div className={chrome.right}>
              <ExpandingSearch label="Search questions" value={query} onChange={setQuery} placeholder="Question, family or note" />
              <button type="button" className={styles.dockButton} onClick={() => openDrawer({ kind: "question" })}>
                <Plus aria-hidden="true" size={14} />
                Question
              </button>
              <GhostPopover
                label="Manage question sets"
                align="end"
                buttonClassName={styles.dockButton}
                panelClassName={styles.setsPanel}
                trigger={<><Layers aria-hidden="true" size={14} />Sets</>}
              >
                <SetsManager
                  sheet={sheet}
                  activeSetId={activeSetId}
                  onSelect={(setId) => setSelectedSetId(setId)}
                  onAdd={createSet}
                  onUpdate={editSet}
                  onMove={(setId, delta) => void moveSet(setId, delta)}
                  onRemove={removeSet}
                  saving={saving}
                />
              </GhostPopover>
              <button type="button" className={styles.dockButton} onClick={() => openDrawer({ kind: "engines" })}>
                <Settings2 aria-hidden="true" size={14} />
                AI targets
              </button>
              <button type="button" className={styles.dockButton} onClick={() => openDrawer({ kind: "grounding" })}>
                <Target aria-hidden="true" size={14} />
                Grounding
              </button>
              <HelpTooltip label="Sheet grounding">
                Sets group related base questions; within a set, rows are questions asked verbatim, columns are shared AI targets, and cells are manual anonymous-mode captures—not live queries. Unobserved cells are not zero. Edits are revision-checked and saved in strategy/geo-questions.json.
              </HelpTooltip>
            </div>
          </>
        }
        footer={
          <>
            <div className={chrome.footerLeft}>
              <StatusPill value={`${Math.round(summary.coverage * 100)}% observed`} tone={summary.observed_cells ? "info" : "neutral"} />
              <span className={chrome.metric}><b>{summary.answered_cells}</b> answered · <b>{summary.no_answer_cells}</b> no answer · <b>{summary.blocked_cells}</b> blocked</span>
              <span className={chrome.metricSeparator}>·</span>
              <span className={chrome.metric}>{sheet.grounding.brand || "No grounding brand"}{sheet.grounding.market ? ` · ${sheet.grounding.market}` : ""}</span>
              {activeSet ? <><span className={chrome.metricSeparator}>·</span><span className={chrome.metric}>{activeSet.name}{activeSet.note ? ` — ${activeSet.note}` : ""}</span></> : null}
            </div>
            <span className={styles.footerNote}>Manual anonymous captures only · nothing is sent to AI engines</span>
          </>
        }
      >
        <div className={styles.tableScroll}>
          {!setQuestions.length ? (
            <div className={styles.empty}>
              <Sparkles size={22} aria-hidden="true" />
              <strong>{activeSet ? `No questions in “${activeSet.name}” yet.` : "No base questions yet."}</strong>
              <span>Add questions to this set, or open Sets to switch to another group.</span>
              <button type="button" className={styles.primaryButton} onClick={() => openDrawer({ kind: "question" })}>Add first question</button>
            </div>
          ) : !filteredQuestions.length ? (
            <div className={styles.empty}>
              <strong>No questions match this search.</strong>
              <span>Try another wording, family, or note.</span>
            </div>
          ) : (
            <table className={styles.sheetTable}>
              <thead>
                <tr>
                  <th className={styles.questionHead}>Question</th>
                  {sheet.engines.length ? sheet.engines.map((engine) => (
                    <th key={engine.id} className={styles.engineHead}>
                      <span>{engine.label}</span>
                      {engine.anonymous_default ? <small title="New captures default to anonymous mode">anon</small> : null}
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
                        <div className={styles.questionTop}>
                          <button type="button" className={styles.questionText} onClick={() => openDrawer({ kind: "question", questionId: question.id })}>
                            {question.text}
                          </button>
                        </div>
                        <div className={styles.questionMeta}>
                          {question.family ? <span className={styles.familyTag}>{question.family}</span> : null}
                          {question.branded ? <StatusPill value="branded" tone="warning" /> : null}
                          <span className={styles.muted}>{observed}/{sheet.engines.length} observed</span>
                          <span className={styles.rowActions}>
                            <button type="button" aria-label="Move question up" disabled={orderIndex <= 0 || saving} onClick={() => void moveQuestion(question.id, -1)}><ArrowUp aria-hidden="true" size={12} /></button>
                            <button type="button" aria-label="Move question down" disabled={orderIndex >= setQuestions.length - 1 || saving} onClick={() => void moveQuestion(question.id, 1)}><ArrowDown aria-hidden="true" size={12} /></button>
                            <button type="button" aria-label="Edit question" onClick={() => openDrawer({ kind: "question", questionId: question.id })}><Pencil aria-hidden="true" size={12} /></button>
                          </span>
                        </div>
                      </td>
                      {sheet.engines.length ? sheet.engines.map((engine) => {
                        const cell = cellMap.get(cellKey(question.id, engine.id)) ?? null;
                        const observation = cell?.observation ?? null;
                        const status = cell?.status ?? "not_observed";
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
                                    <small>{formatDate(observation.captured_at)}</small>
                                  </span>
                                  {observation.answer ? <span className={styles.cellAnswer}>{snippet(observation.answer)}</span> : null}
                                  <span className={styles.cellMeta}>
                                    {signalChips(observation.signals)}
                                    {observation.citations.length ? <span className={styles.citationCount}>{observation.citations.length} cited</span> : null}
                                    {!observation.capture.anonymous || !observation.capture.logged_out ? <span className={styles.notAnonymous}>not anonymous</span> : null}
                                  </span>
                                </>
                              )}
                            </button>
                          </td>
                        );
                      }) : (
                        <td className={styles.cellCell}>
                          <button type="button" className={styles.cell} onClick={() => openDrawer({ kind: "engines" })}>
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
      </WorkbenchFrame>
      {drawerContent}
    </section>
  );
}

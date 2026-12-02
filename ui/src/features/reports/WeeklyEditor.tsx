import {
  Check,
  ChevronDown,
  ChevronRight,
  Edit3,
  FileCode2,
  FileText,
  Loader2,
  Plus,
  RefreshCw,
  Star,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { ApiError, fetchMarkdown, saveMarkdown } from "../../api/client";
import type { MarkdownFile, SubReportSummary, WeeklyReportSummary } from "../../api/types";
import { resolveLocalMarkdownLink } from "../editor/markdownLinks";
import { MarkdownPreview } from "../editor/MarkdownPreview";
import { InlineMarkdown } from "./InlineMarkdown";
import { SUBREPORT_CATEGORY_LABELS } from "./SubReportLibrary";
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
  type CarryOverEntry,
  type OverviewTask,
  type WorkEntry,
} from "./weeklyMarkdown";
import styles from "./WeeklyEditor.module.css";

type Conflict = { disk: MarkdownFile; local: string };
type SectionKey = "overview" | "work" | "carryover" | "other" | "records";

type Props = {
  projectId: string;
  week: WeeklyReportSummary;
  subReports: SubReportSummary[];
  starred: boolean;
  onToggleStar: (path: string, next: boolean, previous: boolean) => Promise<void>;
  onOpenFile: (path: string) => void;
  onSaved?: () => void;
  onViewAllSubReports: () => void;
};

function weekNumber(week: WeeklyReportSummary) {
  return String(week.week).padStart(2, "0");
}

function subReportLabel(path: string, byPath: Map<string, SubReportSummary>): string {
  const match = byPath.get(path);
  if (match?.title) return match.title;
  const filename = path.split("/").pop() || path;
  return filename.replace(/^\d{8}_[a-z]+_/, "").replace(/\.md$/i, "").replace(/-/g, " ");
}

function useAutoSizeTextarea(ref: React.RefObject<HTMLTextAreaElement | null>, value: string, active = true) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !active) return;
    el.style.height = "auto";
    if (el.scrollHeight > 0) {
      el.style.height = `${Math.min(260, Math.max(76, el.scrollHeight))}px`;
    }
  }, [ref, value, active]);
}

function OverviewTaskNode({
  task,
  depth,
  documentPath,
  expandCompletedChildren,
  onToggle,
  onEditText,
  onAddSubtask,
  onDelete,
  onOpenFile,
}: {
  task: OverviewTask;
  depth: number;
  documentPath: string;
  expandCompletedChildren: boolean;
  onToggle: (lineIndex: number) => void;
  onEditText: (lineIndex: number, text: string) => void;
  onAddSubtask: (parentLineIndex: number, text: string) => void;
  onDelete: (lineIndex: number) => void;
  onOpenFile: (path: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(task.text);
  const [addingChild, setAddingChild] = useState(false);
  const [childDraft, setChildDraft] = useState("");
  const [childrenOpen, setChildrenOpen] = useState(() => !task.checked || expandCompletedChildren);
  const editTextareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setDraft(task.text);
  }, [task.text]);

  useEffect(() => {
    if (!task.checked || expandCompletedChildren) {
      setChildrenOpen(true);
    } else if (depth === 0) {
      setChildrenOpen(false);
    }
  }, [expandCompletedChildren, task.checked, depth]);

  useAutoSizeTextarea(editTextareaRef, draft, editing);

  const commitEdit = () => {
    if (draft.trim() && draft.trim() !== task.text) {
      onEditText(task.lineIndex, draft.trim());
    }
    setEditing(false);
  };

  const commitChild = () => {
    if (!childDraft.trim()) return;
    onAddSubtask(task.lineIndex, childDraft.trim());
    setChildDraft("");
    setAddingChild(false);
    setChildrenOpen(true);
  };

  return (
    <li className={styles.taskItem} data-checked={task.checked ? "true" : undefined}>
      <div className={styles.taskRow}>
        <button
          type="button"
          role="checkbox"
          aria-checked={task.checked}
          aria-label={`Toggle task: ${task.text}`}
          className={styles.checkbox}
          onClick={() => onToggle(task.lineIndex)}
        >
          {task.checked ? <Check aria-hidden="true" size={12} strokeWidth={3} /> : null}
        </button>

        {editing ? (
          <div className={styles.inlineEditBox}>
            <textarea
              ref={editTextareaRef}
              aria-label="Edit task text"
              rows={3}
              value={draft}
              autoFocus
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
                  event.preventDefault();
                  commitEdit();
                }
                if (event.key === "Escape") {
                  setDraft(task.text);
                  setEditing(false);
                }
              }}
            />
            <div className={styles.inlineEditActions}>
              <button type="button" className={styles.inlineSave} onClick={commitEdit}>Save</button>
              <button type="button" className={styles.inlineCancel} onClick={() => { setDraft(task.text); setEditing(false); }}>Cancel</button>
              <span className={styles.keyHint}>⌘↵ 保存 · Esc 取消</span>
            </div>
          </div>
        ) : (
          <div className={styles.taskTextWrap}>
            <span className={styles.taskText}>
              <InlineMarkdown text={task.text} documentPath={documentPath} onOpenFile={onOpenFile} />
            </span>
            {task.children.length > 0 && !childrenOpen ? (
              <button type="button" className={styles.subtaskPill} onClick={() => setChildrenOpen(true)}>
                <ChevronRight aria-hidden="true" size={12} />
                <span>{task.children.length} 项子要点</span>
              </button>
            ) : null}
            {task.children.length > 0 && childrenOpen && task.checked ? (
              <button type="button" className={styles.subtaskPill} onClick={() => setChildrenOpen(false)}>
                <ChevronDown aria-hidden="true" size={12} />
                <span>收起</span>
              </button>
            ) : null}
          </div>
        )}

        {!editing ? (
          <div className={styles.rowActions}>
            <button type="button" title="Edit task" aria-label="Edit task" onClick={() => setEditing(true)}>
              <Edit3 aria-hidden="true" size={13} />
            </button>
            <button type="button" title="Add subtask" aria-label="Add subtask" onClick={() => { setAddingChild(true); setChildrenOpen(true); }}>
              <Plus aria-hidden="true" size={13} />
            </button>
            <button type="button" title="Delete task" aria-label="Delete task" onClick={() => onDelete(task.lineIndex)}>
              <Trash2 aria-hidden="true" size={13} />
            </button>
          </div>
        ) : null}
      </div>

      {addingChild ? (
        <div className={styles.childAddBox}>
          <textarea
            aria-label="New subtask"
            placeholder="输入子要点…"
            rows={2}
            value={childDraft}
            autoFocus
            onChange={(event) => setChildDraft(event.target.value)}
            onKeyDown={(event) => {
              if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
                event.preventDefault();
                commitChild();
              }
              if (event.key === "Escape") {
                setChildDraft("");
                setAddingChild(false);
              }
            }}
          />
          <div className={styles.inlineEditActions}>
            <button type="button" className={styles.inlineSave} onClick={commitChild}>Add</button>
            <button type="button" className={styles.inlineCancel} onClick={() => { setChildDraft(""); setAddingChild(false); }}>Cancel</button>
            <span className={styles.keyHint}>⌘↵ 添加 · Esc 取消</span>
          </div>
        </div>
      ) : null}

      {task.children.length > 0 && childrenOpen ? (
        <ul className={styles.subtaskList}>
          {task.children.map((child) => (
            <OverviewTaskNode
              key={child.lineIndex}
              task={child}
              depth={depth + 1}
              documentPath={documentPath}
              expandCompletedChildren={expandCompletedChildren}
              onToggle={onToggle}
              onEditText={onEditText}
              onAddSubtask={onAddSubtask}
              onDelete={onDelete}
              onOpenFile={onOpenFile}
            />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

function WorkEntryCard({
  entry,
  index,
  expanded,
  onToggleExpand,
  documentPath,
  projectId,
  subReportByPath,
  onOpenFile,
  onSaveEntry,
}: {
  entry: WorkEntry;
  index: number;
  expanded: boolean;
  onToggleExpand: () => void;
  documentPath: string;
  projectId: string;
  subReportByPath: Map<string, SubReportSummary>;
  onOpenFile: (path: string) => void;
  onSaveEntry: (entry: WorkEntry, update: { title: string; date: string; bodyMarkdown: string }) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [titleDraft, setTitleDraft] = useState(entry.title);
  const [dateDraft, setDateDraft] = useState(entry.date);
  const [bodyDraft, setBodyDraft] = useState(entry.bodyMarkdown);

  useEffect(() => {
    setTitleDraft(entry.title);
    setDateDraft(entry.date);
    setBodyDraft(entry.bodyMarkdown);
  }, [entry.title, entry.date, entry.bodyMarkdown]);

  const badgeNo = entry.number || String(index + 1);

  const commit = () => {
    if (!titleDraft.trim()) return;
    onSaveEntry(entry, { title: titleDraft.trim(), date: dateDraft.trim(), bodyMarkdown: bodyDraft });
    setEditing(false);
  };

  return (
    <article className={styles.workCard} data-expanded={expanded || editing ? "true" : undefined}>
      <div className={styles.workHead}>
        <button type="button" className={styles.workToggle} aria-expanded={expanded || editing} onClick={onToggleExpand}>
          <span className={styles.workNo}>{badgeNo.padStart(2, "0")}</span>
          <span className={styles.workTitle}>{entry.title}</span>
          {entry.date ? <time className={styles.workDate}>{entry.date}</time> : null}
          {expanded || editing ? <ChevronDown aria-hidden="true" size={15} /> : <ChevronRight aria-hidden="true" size={15} />}
        </button>
        <button
          type="button"
          className={styles.cardEditBtn}
          aria-label={`Edit work section ${entry.title}`}
          onClick={() => {
            setEditing((v) => !v);
            if (!expanded) onToggleExpand();
          }}
        >
          <Edit3 aria-hidden="true" size={13} />
          <span>{editing ? "Close" : "Edit"}</span>
        </button>
      </div>

      {entry.linkedSubReports.length > 0 && !editing ? (
        <div className={styles.linkedPills}>
          {entry.linkedSubReports.map((relPath) => (
            <button key={relPath} type="button" className={styles.linkedPill} onClick={() => onOpenFile(relPath)}>
              <FileText aria-hidden="true" size={12} />
              <span>{subReportLabel(relPath, subReportByPath)}</span>
            </button>
          ))}
        </div>
      ) : null}

      {editing ? (
        <div className={styles.workEditForm}>
          <div className={styles.workEditFields}>
            <label>
              <span>Title</span>
              <input value={titleDraft} onChange={(event) => setTitleDraft(event.target.value)} />
            </label>
            <label>
              <span>Date</span>
              <input value={dateDraft} placeholder="MM-DD" onChange={(event) => setDateDraft(event.target.value)} />
            </label>
          </div>
          <label className={styles.workBodyField}>
            <span>Markdown content</span>
            <textarea rows={8} value={bodyDraft} onChange={(event) => setBodyDraft(event.target.value)} />
          </label>
          <div className={styles.formActions}>
            <button type="button" className={styles.primarySmall} onClick={commit}>Save section</button>
            <button type="button" className={styles.inlineCancel} onClick={() => { setTitleDraft(entry.title); setDateDraft(entry.date); setBodyDraft(entry.bodyMarkdown); setEditing(false); }}>Cancel</button>
          </div>
        </div>
      ) : expanded ? (
        <div className={styles.workBody}>
          <MarkdownPreview
            content={entry.bodyMarkdown}
            documentPath={documentPath}
            projectId={projectId}
            onLocalLink={(href) => {
              const target = resolveLocalMarkdownLink(href, documentPath);
              if (!target) return false;
              onOpenFile(target);
              return true;
            }}
          />
        </div>
      ) : null}
    </article>
  );
}

function CarryOverCard({
  entry,
  documentPath,
  onOpenFile,
  onSave,
  onRemove,
}: {
  entry: CarryOverEntry;
  documentPath: string;
  onOpenFile: (path: string) => void;
  onSave: (lineIndex: number, fields: { title: string; reason: string; followUpDate: string; followUpAction: string }) => void;
  onRemove: (lineIndex: number) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [titleDraft, setTitleDraft] = useState(entry.title);
  const [reasonDraft, setReasonDraft] = useState(entry.reason);
  const [dateDraft, setDateDraft] = useState(entry.followUpDate);
  const [actionDraft, setActionDraft] = useState(entry.followUpAction);

  useEffect(() => {
    setTitleDraft(entry.title);
    setReasonDraft(entry.reason);
    setDateDraft(entry.followUpDate);
    setActionDraft(entry.followUpAction);
  }, [entry.title, entry.reason, entry.followUpDate, entry.followUpAction]);

  const commit = () => {
    if (!titleDraft.trim()) return;
    onSave(entry.lineIndex, {
      title: titleDraft.trim(),
      reason: reasonDraft.trim(),
      followUpDate: dateDraft.trim(),
      followUpAction: actionDraft.trim(),
    });
    setEditing(false);
  };

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
      event.preventDefault();
      commit();
    }
    if (event.key === "Escape") {
      setEditing(false);
    }
  };

  return (
    <li className={styles.carryCard}>
      {editing ? (
        <div className={styles.carryForm} onKeyDown={handleKeyDown}>
          <div className={styles.carryGrid}>
            <label>
              <span>任务名</span>
              <input value={titleDraft} onChange={(event) => setTitleDraft(event.target.value)} />
            </label>
            <label>
              <span>后续日期</span>
              <input value={dateDraft} placeholder="YYYY-MM-DD or MM-DD" onChange={(event) => setDateDraft(event.target.value)} />
            </label>
          </div>
          <label>
            <span>原因 / 现状</span>
            <textarea rows={3} value={reasonDraft} onChange={(event) => setReasonDraft(event.target.value)} />
          </label>
          <label>
            <span>后续动作</span>
            <textarea rows={2} value={actionDraft} onChange={(event) => setActionDraft(event.target.value)} />
          </label>
          <div className={styles.formActions}>
            <button type="button" className={styles.primarySmall} onClick={commit}>Save item</button>
            <button type="button" className={styles.inlineCancel} onClick={() => setEditing(false)}>Cancel</button>
            <span className={styles.keyHint}>⌘↵ 保存 · Esc 取消</span>
          </div>
        </div>
      ) : (
        <div className={styles.carryRow}>
          <div className={styles.carryMain}>
            <div className={styles.carryTitleLine}>
              <strong><InlineMarkdown text={entry.title} documentPath={documentPath} onOpenFile={onOpenFile} /></strong>
              {entry.followUpDate || entry.followUpAction ? (
                <span className={styles.followBadge}>
                  后续 {entry.followUpDate}{entry.followUpAction ? ` · ${entry.followUpAction}` : ""}
                </span>
              ) : null}
            </div>
            {entry.reason ? (
              <p className={styles.carryReason}>
                <InlineMarkdown text={entry.reason} documentPath={documentPath} onOpenFile={onOpenFile} />
              </p>
            ) : null}
            {entry.children.length > 0 ? (
              <ul className={styles.carryChildren}>
                {entry.children.map((child) => (
                  <li key={child.lineIndex}>
                    <InlineMarkdown text={child.rawText} documentPath={documentPath} onOpenFile={onOpenFile} />
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          <div className={styles.carryActions}>
            <button type="button" aria-label={`Edit carry-over ${entry.title}`} onClick={() => setEditing(true)}>
              <Edit3 aria-hidden="true" size={13} />
            </button>
            <button type="button" className={styles.removeCarryBtn} title="移出遗留" onClick={() => onRemove(entry.lineIndex)}>
              移出遗留
            </button>
          </div>
        </div>
      )}
    </li>
  );
}

export function WeeklyEditor({
  projectId,
  week,
  subReports,
  starred,
  onToggleStar,
  onOpenFile,
  onSaved,
  onViewAllSubReports,
}: Props) {
  const [file, setFile] = useState<MarkdownFile | null>(null);
  const [content, setContent] = useState("");
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<Conflict | null>(null);
  const [activeSection, setActiveSection] = useState<SectionKey>("overview");
  const [expandCompletedChildren, setExpandCompletedChildren] = useState(false);
  const [expandedWorkIds, setExpandedWorkIds] = useState<Record<string, boolean>>({});
  const [newTaskText, setNewTaskText] = useState("");
  const [addingWork, setAddingWork] = useState(false);
  const [newWorkTitle, setNewWorkTitle] = useState("");
  const [newWorkDate, setNewWorkDate] = useState("");
  const [newWorkBody, setNewWorkBody] = useState("");
  const [addingCarry, setAddingCarry] = useState(false);
  const [newCarryTitle, setNewCarryTitle] = useState("");
  const [newCarryReason, setNewCarryReason] = useState("");
  const [newCarryDate, setNewCarryDate] = useState("");
  const [newCarryAction, setNewCarryAction] = useState("");
  const [editingOther, setEditingOther] = useState(false);
  const [otherDraft, setOtherDraft] = useState("");

  const revisionRef = useRef<string>("");
  const saveChainRef = useRef<Promise<void>>(Promise.resolve());
  const overviewRef = useRef<HTMLElement>(null);
  const workRef = useRef<HTMLElement>(null);
  const carryRef = useRef<HTMLElement>(null);
  const otherRef = useRef<HTMLElement>(null);
  const recordsRef = useRef<HTMLElement>(null);

  const load = useCallback(async () => {
    setFile(null);
    setError(null);
    setConflict(null);
    try {
      const loaded = await fetchMarkdown(projectId, week.path);
      setFile(loaded);
      setContent(loaded.content);
      revisionRef.current = loaded.revision;
      setSaveState("idle");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to load weekly report");
    }
  }, [projectId, week.path]);

  useEffect(() => {
    setExpandedWorkIds({});
    setAddingWork(false);
    setAddingCarry(false);
    setEditingOther(false);
    setActiveSection("overview");
    void load();
  }, [load]);

  const parsed = useMemo(() => parseWeeklyMarkdown(content), [content]);
  const subReportByPath = useMemo(() => new Map(subReports.map((r) => [r.path, r])), [subReports]);

  useEffect(() => {
    setOtherDraft(parsed.otherSection?.bodyMarkdown || "");
  }, [parsed.otherSection?.bodyMarkdown]);

  useEffect(() => {
    if (!file || typeof IntersectionObserver === "undefined") return;
    const entries: Array<[SectionKey, HTMLElement | null]> = [
      ["overview", overviewRef.current],
      ["work", workRef.current],
      ["carryover", carryRef.current],
      ["other", otherRef.current],
      ["records", recordsRef.current],
    ];
    const observed = entries.filter((item): item is [SectionKey, HTMLElement] => Boolean(item[1]));
    if (observed.length === 0) return;

    const rootEl = overviewRef.current?.closest("[data-weekly-desk-scroll]") as HTMLElement | null;
    const observer = new IntersectionObserver(
      (list) => {
        const visible = list
          .filter((item) => item.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible.length === 0) return;
        const found = observed.find(([, el]) => el === visible[0].target);
        if (found) setActiveSection(found[0]);
      },
      { root: rootEl || null, rootMargin: "-72px 0px -60% 0px", threshold: 0 },
    );
    observed.forEach(([, el]) => observer.observe(el));
    return () => observer.disconnect();
  }, [file, parsed.otherSection, parsed.customSections.length, subReports.length]);

  const persistContent = useCallback((nextContent: string) => {
    setContent(nextContent);
    setError(null);
    saveChainRef.current = saveChainRef.current.then(async () => {
      if (!revisionRef.current) return;
      setSaveState("saving");
      try {
        const saved = await saveMarkdown(projectId, week.path, nextContent, revisionRef.current);
        revisionRef.current = saved.revision;
        setFile((current) => (current ? { ...current, content: nextContent, revision: saved.revision, modified_at: saved.modified_at } : current));
        setSaveState("saved");
        setConflict(null);
        onSaved?.();
      } catch (reason) {
        if (reason instanceof ApiError && reason.status === 409) {
          const disk = await fetchMarkdown(projectId, week.path);
          revisionRef.current = disk.revision;
          setConflict({ disk, local: nextContent });
          setSaveState("idle");
        } else {
          setError(reason instanceof Error ? reason.message : "Unable to save weekly report");
          setSaveState("idle");
        }
      }
    });
  }, [onSaved, projectId, week.path]);

  const allWorkExpanded = parsed.workEntries.length > 0 && parsed.workEntries.every((entry, idx) => expandedWorkIds[entry.id] ?? (idx < 2 || parsed.workEntries.length <= 3));

  const toggleAllWork = () => {
    const target = !allWorkExpanded;
    const next: Record<string, boolean> = {};
    parsed.workEntries.forEach((entry) => { next[entry.id] = target; });
    setExpandedWorkIds(next);
  };

  const jumpTo = (key: SectionKey, ref: React.RefObject<HTMLElement | null>) => {
    setActiveSection(key);
    ref.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  };

  const commitNewTask = () => {
    if (!newTaskText.trim()) return;
    const next = addOverviewTask(content, newTaskText.trim());
    setNewTaskText("");
    persistContent(next);
  };

  const commitNewWork = () => {
    if (!newWorkTitle.trim()) return;
    const next = addWorkEntry(content, { title: newWorkTitle.trim(), date: newWorkDate.trim(), bodyMarkdown: newWorkBody });
    setNewWorkTitle("");
    setNewWorkDate("");
    setNewWorkBody("");
    setAddingWork(false);
    persistContent(next);
  };

  const commitNewCarry = () => {
    if (!newCarryTitle.trim()) return;
    const next = addCarryOverEntry(content, {
      title: newCarryTitle.trim(),
      reason: newCarryReason.trim(),
      followUpDate: newCarryDate.trim(),
      followUpAction: newCarryAction.trim(),
    });
    setNewCarryTitle("");
    setNewCarryReason("");
    setNewCarryDate("");
    setNewCarryAction("");
    setAddingCarry(false);
    persistContent(next);
  };

  return (
    <article className={styles.editor} aria-labelledby="weekly-selected-heading">
      <header className={styles.hero}>
        <div className={styles.heroTitle}>
          <span className={styles.kicker}>Work archive</span>
          <h2 id="weekly-selected-heading"><span className={styles.heroYear}>{week.year}</span> Week {weekNumber(week)}</h2>
          <p className={styles.heroDisplay} aria-hidden="true"><span className={styles.heroYear}>{week.year}</span> Week {weekNumber(week)}</p>
          <p className={styles.metaLine}>
            <span>{week.start} → {week.end}</span>
            <small>·</small>
            <span>速览 {parsed.overviewStats.checked}/{parsed.overviewStats.total}</span>
            <small>·</small>
            <span>实质工作 {parsed.workEntries.length}</span>
            <small>·</small>
            <span>遗留 {parsed.carryOver.length}</span>
          </p>
        </div>

        <div className={styles.heroControls}>
          <span className={styles.saveStatus} aria-live="polite">
            {saveState === "saving" ? "Saving…" : saveState === "saved" ? "Saved" : ""}
          </span>

          <button
            type="button"
            className={styles.rawIconBtn}
            aria-label="Open raw Markdown"
            title="Open raw Markdown"
            onClick={() => onOpenFile(week.path)}
          >
            <FileCode2 aria-hidden="true" size={15} />
          </button>

          <button
            type="button"
            className={styles.starBtn}
            aria-label={starred ? "Remove report star" : "Star report"}
            aria-pressed={starred}
            onClick={() => void onToggleStar(week.path, !starred, starred)}
          >
            <Star aria-hidden="true" size={15} fill={starred ? "currentColor" : "none"} />
          </button>
        </div>
      </header>

      {error ? <div className={styles.error} role="alert">{error}</div> : null}

      {conflict ? (
        <div className={styles.conflict} role="alert">
          <strong>This file changed outside the editor.</strong>
          <span>Open raw Markdown or reload the latest disk version before saving over it.</span>
          <button type="button" onClick={() => onOpenFile(week.path)}>Open raw Markdown</button>
          <button type="button" onClick={() => {
            setFile(conflict.disk);
            setContent(conflict.disk.content);
            revisionRef.current = conflict.disk.revision;
            setConflict(null);
            setSaveState("saved");
          }}>
            <RefreshCw aria-hidden="true" size={13} /> Reload disk version
          </button>
          <button type="button" onClick={() => setConflict(null)}>Keep local</button>
        </div>
      ) : null}

      {!file ? (
        <div className={styles.loadingState} role="status">
          <div className={styles.loadingLabel}>
            <Loader2 aria-hidden="true" size={14} className={styles.spinIcon} />
            <span>Loading weekly report…</span>
          </div>
          <div className={styles.skeletonPills} aria-hidden="true">
            <span /><span /><span /><span />
          </div>
          <div className={styles.skeletonRows} aria-hidden="true">
            <span className={styles.skeletonWide} />
            <span className={styles.skeletonMed} />
            <span className={styles.skeletonWide} />
            <span className={styles.skeletonShort} />
          </div>
        </div>
      ) : (
        <>
          <nav className={styles.jumpBar} aria-label="Weekly sections">
            <div className={styles.jumpPills}>
              <button type="button" data-active={activeSection === "overview" ? "true" : undefined} onClick={() => jumpTo("overview", overviewRef)}>
                速览 <b>{parsed.overviewStats.checked}/{parsed.overviewStats.total}</b>
              </button>
              <button type="button" data-active={activeSection === "work" ? "true" : undefined} onClick={() => jumpTo("work", workRef)}>
                实质工作 <b>{parsed.workEntries.length}</b>
              </button>
              <button type="button" data-active={activeSection === "carryover" ? "true" : undefined} onClick={() => jumpTo("carryover", carryRef)}>
                遗留工作 <b>{parsed.carryOver.length}</b>
              </button>
              {(parsed.otherSection || parsed.customSections.length > 0) ? (
                <button type="button" data-active={activeSection === "other" ? "true" : undefined} onClick={() => jumpTo("other", otherRef)}>
                  其他
                </button>
              ) : null}
              {subReports.length > 0 ? (
                <button type="button" data-active={activeSection === "records" ? "true" : undefined} onClick={() => jumpTo("records", recordsRef)}>
                  本周子报告 <b>{subReports.length}</b>
                </button>
              ) : null}
            </div>
            <div className={styles.jumpContext}>
              <span className={styles.jumpWeek}>W{weekNumber(week)}</span>
              {saveState !== "idle" ? (
                <span className={styles.jumpSave}>{saveState === "saving" ? "Saving…" : "Saved"}</span>
              ) : null}
            </div>
          </nav>

          {/* 1. 速览 */}
          <section ref={overviewRef} className={styles.sectionCard} aria-label="速览">
            <div className={styles.sectionHead}>
              <div>
                <h3>速览</h3>
                <span className={styles.sectionMeta}>{parsed.overviewStats.checked} of {parsed.overviewStats.total} completed</span>
              </div>
              {parsed.overviewStats.subtaskCount > 0 ? (
                <button type="button" className={styles.ghostBtn} onClick={() => setExpandCompletedChildren((v) => !v)}>
                  {expandCompletedChildren ? "收起已完成子项" : "展开已完成子项"}
                </button>
              ) : null}
            </div>

            <div className={styles.sectionBody}>
              {parsed.overview.length === 0 ? (
                <p className={styles.empty}>暂无速览条目，可在下方直接新增。</p>
              ) : (
                <ul className={styles.taskList}>
                  {parsed.overview.map((task) => (
                    <OverviewTaskNode
                      key={task.lineIndex}
                      task={task}
                      depth={0}
                      documentPath={week.path}
                      expandCompletedChildren={expandCompletedChildren}
                      onToggle={(lineIndex) => persistContent(toggleOverviewTask(content, lineIndex))}
                      onEditText={(lineIndex, text) => persistContent(updateOverviewTaskText(content, lineIndex, text))}
                      onAddSubtask={(parentLine, text) => persistContent(addOverviewTask(content, text, parentLine))}
                      onDelete={(lineIndex) => persistContent(deleteOverviewTask(content, lineIndex))}
                      onOpenFile={onOpenFile}
                    />
                  ))}
                </ul>
              )}

              <div className={styles.addBox}>
                <textarea
                  aria-label="Add overview task"
                  rows={2}
                  placeholder="新增速览任务（Enter 添加，Shift+Enter 换行）…"
                  value={newTaskText}
                  onChange={(event) => setNewTaskText(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.shiftKey) {
                      event.preventDefault();
                      commitNewTask();
                    }
                  }}
                />
                <button type="button" className={styles.ghostBtn} disabled={!newTaskText.trim()} onClick={commitNewTask}>
                  <Plus aria-hidden="true" size={14} /><span>添加</span>
                </button>
              </div>
            </div>
          </section>

          {/* 2. 实质工作 */}
          <section ref={workRef} className={styles.sectionCard} aria-label="实质工作">
            <div className={styles.sectionHead}>
              <div>
                <h3>实质工作</h3>
                <span className={styles.sectionMeta}>{parsed.workEntries.length} sections</span>
              </div>
              <div className={styles.sectionActions}>
                {parsed.workEntries.length > 0 ? (
                  <button type="button" className={styles.ghostBtn} onClick={toggleAllWork}>
                    {allWorkExpanded ? "全部收起" : "展开全部"}
                  </button>
                ) : null}
                <button type="button" className={styles.ghostBtn} onClick={() => setAddingWork((v) => !v)}>
                  <Plus aria-hidden="true" size={14} /><span>新增事项</span>
                </button>
              </div>
            </div>

            <div className={styles.sectionBody}>
              {addingWork ? (
                <div className={styles.workAddBox}>
                  <div className={styles.workEditFields}>
                    <label>
                      <span>事项标题</span>
                      <input value={newWorkTitle} placeholder="例如：集合页 Schema 线上验收" onChange={(event) => setNewWorkTitle(event.target.value)} />
                    </label>
                    <label>
                      <span>日期</span>
                      <input value={newWorkDate} placeholder="MM-DD" onChange={(event) => setNewWorkDate(event.target.value)} />
                    </label>
                  </div>
                  <label className={styles.workBodyField}>
                    <span>要点 Markdown</span>
                    <textarea rows={5} value={newWorkBody} placeholder="- 要点 1&#10;- 详情：[报告](reports/...)" onChange={(event) => setNewWorkBody(event.target.value)} />
                  </label>
                  <div className={styles.formActions}>
                    <button type="button" className={styles.primarySmall} onClick={commitNewWork}>添加事项</button>
                    <button type="button" className={styles.inlineCancel} onClick={() => setAddingWork(false)}>Cancel</button>
                  </div>
                </div>
              ) : null}

              {parsed.workEntries.length === 0 && !parsed.workLeadMarkdown ? (
                <p className={styles.empty}>暂无实质工作记录。</p>
              ) : (
                <div className={styles.workList}>
                  {parsed.workEntries.map((entry, idx) => (
                    <WorkEntryCard
                      key={entry.id}
                      entry={entry}
                      index={idx}
                      expanded={expandedWorkIds[entry.id] ?? (idx < 2 || parsed.workEntries.length <= 3)}
                      onToggleExpand={() => setExpandedWorkIds((cur) => ({ ...cur, [entry.id]: !(cur[entry.id] ?? (idx < 2 || parsed.workEntries.length <= 3)) }))}
                      documentPath={week.path}
                      projectId={projectId}
                      subReportByPath={subReportByPath}
                      onOpenFile={onOpenFile}
                      onSaveEntry={(target, update) => persistContent(updateWorkEntry(content, target, update))}
                    />
                  ))}
                  {parsed.workEntries.length === 0 && parsed.workLeadMarkdown ? (
                    <div className={styles.workBody}>
                      <MarkdownPreview
                        content={parsed.workLeadMarkdown}
                        documentPath={week.path}
                        projectId={projectId}
                        onLocalLink={(href) => {
                          const target = resolveLocalMarkdownLink(href, week.path);
                          if (!target) return false;
                          onOpenFile(target);
                          return true;
                        }}
                      />
                    </div>
                  ) : null}
                </div>
              )}
            </div>
          </section>

          {/* 3. 遗留工作 */}
          <section ref={carryRef} className={styles.sectionCard} aria-label="遗留工作">
            <div className={styles.sectionHead}>
              <div>
                <h3>遗留工作</h3>
                <span className={styles.sectionMeta}>{parsed.carryOver.length} carried items</span>
              </div>
              <button type="button" className={styles.ghostBtn} onClick={() => setAddingCarry((v) => !v)}>
                <Plus aria-hidden="true" size={14} /><span>添加遗留项</span>
              </button>
            </div>

            <div className={styles.sectionBody}>
              {addingCarry ? (
                <div
                  className={styles.carryForm}
                  onKeyDown={(event) => {
                    if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
                      event.preventDefault();
                      commitNewCarry();
                    }
                    if (event.key === "Escape") setAddingCarry(false);
                  }}
                >
                  <div className={styles.carryGrid}>
                    <label>
                      <span>任务名</span>
                      <input value={newCarryTitle} placeholder="例如：PR #122 线上验收" onChange={(event) => setNewCarryTitle(event.target.value)} />
                    </label>
                    <label>
                      <span>后续日期</span>
                      <input value={newCarryDate} placeholder="YYYY-MM-DD or MM-DD" onChange={(event) => setNewCarryDate(event.target.value)} />
                    </label>
                  </div>
                  <label>
                    <span>原因 / 现状</span>
                    <textarea rows={3} value={newCarryReason} placeholder="为何本周内无法完成" onChange={(event) => setNewCarryReason(event.target.value)} />
                  </label>
                  <label>
                    <span>后续动作</span>
                    <textarea rows={2} value={newCarryAction} placeholder="例如：按 finalized 数据复核" onChange={(event) => setNewCarryAction(event.target.value)} />
                  </label>
                  <div className={styles.formActions}>
                    <button type="button" className={styles.primarySmall} onClick={commitNewCarry}>确认添加</button>
                    <button type="button" className={styles.inlineCancel} onClick={() => setAddingCarry(false)}>Cancel</button>
                    <span className={styles.keyHint}>⌘↵ 添加 · Esc 取消</span>
                  </div>
                </div>
              ) : null}

              {parsed.carryOver.length === 0 ? (
                <p className={styles.empty}>本周暂无遗留工作。</p>
              ) : (
                <ul className={styles.carryList}>
                  {parsed.carryOver.map((entry) => (
                    <CarryOverCard
                      key={entry.lineIndex}
                      entry={entry}
                      documentPath={week.path}
                      onOpenFile={onOpenFile}
                      onSave={(lineIndex, fields) => persistContent(updateCarryOverEntry(content, lineIndex, fields))}
                      onRemove={(lineIndex) => persistContent(removeCarryOverEntry(content, lineIndex))}
                    />
                  ))}
                </ul>
              )}
            </div>
          </section>

          {/* 4. 其他 + Custom sections */}
          {(parsed.otherSection || parsed.customSections.length > 0) ? (
            <section ref={otherRef} className={styles.sectionCard} aria-label="其他">
              <div className={styles.sectionHead}>
                <div>
                  <h3>其他</h3>
                </div>
                {parsed.otherSection ? (
                  <button type="button" className={styles.ghostBtn} onClick={() => setEditingOther((v) => !v)}>
                    <Edit3 aria-hidden="true" size={13} /><span>{editingOther ? "Close" : "Edit"}</span>
                  </button>
                ) : null}
              </div>

              <div className={styles.sectionBody}>
                {editingOther ? (
                  <div className={styles.workEditForm}>
                    <textarea rows={5} value={otherDraft} onChange={(event) => setOtherDraft(event.target.value)} />
                    <div className={styles.formActions}>
                      <button type="button" className={styles.primarySmall} onClick={() => { persistContent(updateOtherSection(content, otherDraft)); setEditingOther(false); }}>Save</button>
                      <button type="button" className={styles.inlineCancel} onClick={() => { setOtherDraft(parsed.otherSection?.bodyMarkdown || ""); setEditingOther(false); }}>Cancel</button>
                    </div>
                  </div>
                ) : parsed.otherSection?.bodyMarkdown ? (
                  <div className={styles.otherBody}>
                    <MarkdownPreview
                      content={parsed.otherSection.bodyMarkdown}
                      documentPath={week.path}
                      projectId={projectId}
                      onLocalLink={(href) => {
                        const target = resolveLocalMarkdownLink(href, week.path);
                        if (!target) return false;
                        onOpenFile(target);
                        return true;
                      }}
                    />
                  </div>
                ) : null}

                {parsed.customSections.map((sec) => (
                  <div key={sec.heading} className={styles.customBlock}>
                    <h4>{sec.heading}</h4>
                    <MarkdownPreview
                      content={sec.bodyMarkdown}
                      documentPath={week.path}
                      projectId={projectId}
                      onLocalLink={(href) => {
                        const target = resolveLocalMarkdownLink(href, week.path);
                        if (!target) return false;
                        onOpenFile(target);
                        return true;
                      }}
                    />
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {/* 5. 本周子报告 */}
          {subReports.length > 0 ? (
            <section ref={recordsRef} className={styles.sectionCard} aria-label="This week sub-reports">
              <div className={styles.sectionHead}>
                <div>
                  <h3>本周关联子报告</h3>
                  <span className={styles.sectionMeta}>{subReports.length} records</span>
                </div>
                <button type="button" className={styles.viewAllLink} onClick={onViewAllSubReports}>
                  View all sub-reports
                </button>
              </div>
              <div className={styles.sectionBody}>
                <ul className={styles.weekRecordsList}>
                  {subReports.map((report) => (
                    <li key={report.path} className={styles.weekRecordRow}>
                      <button type="button" className={styles.weekRecordOpen} onClick={() => onOpenFile(report.path)}>
                        <span className={styles.weekRecordBadge}>{SUBREPORT_CATEGORY_LABELS[report.category] || report.category}</span>
                        <span className={styles.weekRecordTitle}>{report.title || report.topic}</span>
                        <time>{report.date.slice(0, 4)}-{report.date.slice(4, 6)}-{report.date.slice(6, 8)}</time>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          ) : null}
        </>
      )}
    </article>
  );
}

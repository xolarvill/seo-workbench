export type SectionKind = "overview" | "work" | "carryover" | "other" | "custom";

export type OverviewTask = {
  lineIndex: number;
  indent: number;
  checked: boolean;
  text: string;
  children: OverviewTask[];
};

export type WorkEntry = {
  id: string;
  lineIndex: number;
  endLine: number;
  number: string;
  title: string;
  date: string;
  rawHeading: string;
  bodyMarkdown: string;
  linkedSubReports: string[];
};

export type CarryOverEntry = {
  lineIndex: number;
  indent: number;
  checked: boolean;
  rawText: string;
  title: string;
  reason: string;
  followUpDate: string;
  followUpAction: string;
  children: CarryOverEntry[];
};

export type WeeklySectionBlock = {
  kind: SectionKind;
  heading: string;
  headingLine: number;
  startLine: number;
  endLine: number;
};

export type CustomSection = {
  heading: string;
  startLine: number;
  endLine: number;
  bodyMarkdown: string;
};

export type ParsedWeeklyReport = {
  title: string;
  titleLine: number | null;
  sections: WeeklySectionBlock[];
  overview: OverviewTask[];
  overviewStats: { checked: number; total: number; subtaskCount: number };
  workEntries: WorkEntry[];
  workLeadMarkdown: string;
  carryOver: CarryOverEntry[];
  otherSection: { startLine: number; endLine: number; bodyMarkdown: string } | null;
  customSections: CustomSection[];
};

const CHECKBOX_LINE = /^(\s*)- \[([ xX])\] (.*)$/;
const BULLET_LINE = /^(\s*)- (?:\[([ xX])\] )?(.+)$/;
const WORK_HEADING = /^###\s+(?:(\d+(?:\.\d+)*)\.\s+)?(.+?)(?:[（(]([^）)]*\d{2}-\d{2}[^）)]*)[）)])?\s*$/;
const SUBREPORT_REF = /(?:reports\/)?(\d{8}_[a-z]+_[^)\s`"'<>]+\.md)/g;

function splitLinesPreservingStyle(raw: string) {
  const eol = raw.includes("\r\n") ? "\r\n" : "\n";
  const hasTrailingNewline = raw.endsWith("\r\n") || raw.endsWith("\n");
  const normalized = raw.replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");
  if (hasTrailingNewline) lines.pop();
  return { lines, eol, hasTrailingNewline };
}

function joinLines(lines: string[], eol: string, hasTrailingNewline: boolean) {
  const body = lines.join(eol);
  return hasTrailingNewline ? `${body}${eol}` : body;
}

function classifySection(heading: string): SectionKind {
  const trimmed = heading.trim();
  if (trimmed === "速览") return "overview";
  if (trimmed === "实质工作") return "work";
  if (trimmed === "遗留工作" || trimmed === "遗留" || trimmed === "遗留项" || trimmed.includes("遗留")) return "carryover";
  if (trimmed === "其他") return "other";
  return "custom";
}

function extractLinkedSubReports(text: string): string[] {
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const match of text.matchAll(SUBREPORT_REF)) {
    const canonical = `reports/${match[1]}`;
    if (!seen.has(canonical)) {
      seen.add(canonical);
      ordered.push(canonical);
    }
  }
  return ordered;
}

function trimOuterBlankLines(lines: string[]): string {
  let start = 0;
  let end = lines.length;
  while (start < end && lines[start].trim() === "") start += 1;
  while (end > start && lines[end - 1].trim() === "") end -= 1;
  return lines.slice(start, end).join("\n");
}

function parseCarryOverFields(rawText: string): {
  title: string;
  reason: string;
  followUpDate: string;
  followUpAction: string;
} {
  let title = "";
  let rest = rawText.trim();
  const bold = rest.match(/^\*\*(.+?)\*\*\s*[：:]?\s*(.*)$/);
  if (bold) {
    title = bold[1].trim();
    rest = bold[2].trim();
  } else {
    const colonIdx = rest.search(/[：:]/);
    if (colonIdx > 0) {
      title = rest.slice(0, colonIdx).trim();
      rest = rest.slice(colonIdx + 1).trim();
    } else {
      title = rest;
      rest = "";
    }
  }

  let reason = rest;
  let followUpDate = "";
  let followUpAction = "";
  const followMatch = rest.match(/^(.*?)(?:[；;]\s*|\s+)后续[：:]\s*(.+)$/);
  if (followMatch) {
    reason = followMatch[1].trim().replace(/[；;]+$/, "").trim();
    const followRaw = followMatch[2].trim();
    const dateMatch = followRaw.match(/^(\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2})(?:\s*(.*))?$/);
    if (dateMatch) {
      followUpDate = dateMatch[1];
      followUpAction = (dateMatch[2] || "").trim();
    } else {
      followUpAction = followRaw;
    }
  }

  return { title, reason, followUpDate, followUpAction };
}

function parseOverviewTasks(lines: string[], startLine: number, endLine: number): OverviewTask[] {
  const roots: OverviewTask[] = [];
  const stack: OverviewTask[] = [];
  for (let i = startLine; i <= endLine; i += 1) {
    const line = lines[i];
    if (line.startsWith("> ")) continue;
    const match = line.match(CHECKBOX_LINE);
    if (!match) continue;
    const task: OverviewTask = {
      lineIndex: i,
      indent: match[1].length,
      checked: match[2].toLowerCase() === "x",
      text: match[3],
      children: [],
    };
    while (stack.length > 0 && stack[stack.length - 1].indent >= task.indent) {
      stack.pop();
    }
    if (stack.length === 0) roots.push(task);
    else stack[stack.length - 1].children.push(task);
    stack.push(task);
  }
  return roots;
}

function countSubtasks(tasks: OverviewTask[]): number {
  return tasks.reduce((sum, task) => sum + task.children.length + countSubtasks(task.children), 0);
}

function parseCarryOverEntries(lines: string[], startLine: number, endLine: number): CarryOverEntry[] {
  const roots: CarryOverEntry[] = [];
  const stack: CarryOverEntry[] = [];
  for (let i = startLine; i <= endLine; i += 1) {
    const line = lines[i];
    if (line.startsWith("> ")) continue;
    const match = line.match(BULLET_LINE);
    if (!match) continue;
    const rawText = match[3].trim();
    const fields = parseCarryOverFields(rawText);
    const entry: CarryOverEntry = {
      lineIndex: i,
      indent: match[1].length,
      checked: (match[2] || " ").toLowerCase() === "x",
      rawText,
      ...fields,
      children: [],
    };
    while (stack.length > 0 && stack[stack.length - 1].indent >= entry.indent) {
      stack.pop();
    }
    if (stack.length === 0) roots.push(entry);
    else stack[stack.length - 1].children.push(entry);
    stack.push(entry);
  }
  return roots;
}

function parseWorkEntries(lines: string[], startLine: number, endLine: number): { entries: WorkEntry[]; leadMarkdown: string } {
  const headings: number[] = [];
  for (let i = startLine; i <= endLine; i += 1) {
    if (lines[i].startsWith("### ")) headings.push(i);
  }
  if (headings.length === 0) {
    return { entries: [], leadMarkdown: trimOuterBlankLines(lines.slice(startLine, endLine + 1)) };
  }
  const leadMarkdown = trimOuterBlankLines(lines.slice(startLine, headings[0]));
  const entries: WorkEntry[] = headings.map((headingIdx, idx) => {
    const nextHeadingIdx = idx + 1 < headings.length ? headings[idx + 1] - 1 : endLine;
    let entryEnd = nextHeadingIdx;
    while (entryEnd > headingIdx && lines[entryEnd].trim() === "") entryEnd -= 1;
    const rawHeading = lines[headingIdx];
    const match = rawHeading.match(WORK_HEADING);
    const number = match?.[1] || "";
    const title = (match?.[2] || rawHeading.replace(/^###\s+/, "")).trim();
    const date = (match?.[3] || "").trim();
    const bodyMarkdown = trimOuterBlankLines(lines.slice(headingIdx + 1, entryEnd + 1));
    return {
      id: `work-${headingIdx}`,
      lineIndex: headingIdx,
      endLine: entryEnd,
      number,
      title,
      date,
      rawHeading,
      bodyMarkdown,
      linkedSubReports: extractLinkedSubReports(`${rawHeading}\n${bodyMarkdown}`),
    };
  });
  return { entries, leadMarkdown };
}

export function parseWeeklyMarkdown(raw: string): ParsedWeeklyReport {
  const { lines } = splitLinesPreservingStyle(raw);
  let title = "";
  let titleLine: number | null = null;
  const sectionStarts: Array<{ heading: string; headingLine: number; kind: SectionKind }> = [];

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (titleLine === null && line.startsWith("# ")) {
      title = line.slice(2).trim();
      titleLine = i;
      continue;
    }
    if (line.startsWith("## ")) {
      const heading = line.slice(3).trim();
      sectionStarts.push({ heading, headingLine: i, kind: classifySection(heading) });
    }
  }

  const sections: WeeklySectionBlock[] = sectionStarts.map((sec, idx) => ({
    ...sec,
    startLine: sec.headingLine + 1,
    endLine: idx + 1 < sectionStarts.length ? sectionStarts[idx + 1].headingLine - 1 : lines.length - 1,
  }));

  const overviewSec = sections.find((s) => s.kind === "overview");
  const overview = overviewSec ? parseOverviewTasks(lines, overviewSec.startLine, overviewSec.endLine) : [];
  const overviewStats = {
    checked: overview.filter((t) => t.checked).length,
    total: overview.length,
    subtaskCount: countSubtasks(overview),
  };

  const workSec = sections.find((s) => s.kind === "work");
  const workParsed = workSec ? parseWorkEntries(lines, workSec.startLine, workSec.endLine) : { entries: [], leadMarkdown: "" };

  const carrySec = sections.find((s) => s.kind === "carryover");
  const carryOver = carrySec ? parseCarryOverEntries(lines, carrySec.startLine, carrySec.endLine) : [];

  const otherSec = sections.find((s) => s.kind === "other");
  const otherSection = otherSec
    ? {
        startLine: otherSec.startLine,
        endLine: otherSec.endLine,
        bodyMarkdown: trimOuterBlankLines(lines.slice(otherSec.startLine, otherSec.endLine + 1)),
      }
    : null;

  const customSections: CustomSection[] = sections
    .filter((s) => s.kind === "custom")
    .map((s) => ({
      heading: s.heading,
      startLine: s.startLine,
      endLine: s.endLine,
      bodyMarkdown: trimOuterBlankLines(lines.slice(s.startLine, s.endLine + 1)),
    }));

  return {
    title,
    titleLine,
    sections,
    overview,
    overviewStats,
    workEntries: workParsed.entries,
    workLeadMarkdown: workParsed.leadMarkdown,
    carryOver,
    otherSection,
    customSections,
  };
}

function findSectionInsertionIndex(lines: string[], section: WeeklySectionBlock): number {
  let idx = section.endLine;
  while (idx >= section.startLine && lines[idx].trim() === "") idx -= 1;
  return idx + 1;
}

function ensureSection(raw: string, kind: SectionKind, headingText: string): { lines: string[]; eol: string; hasTrailingNewline: boolean; section: WeeklySectionBlock } {
  const { lines, eol, hasTrailingNewline } = splitLinesPreservingStyle(raw);
  const parsed = parseWeeklyMarkdown(raw);
  const existing = parsed.sections.find((s) => s.kind === kind);
  if (existing) return { lines, eol, hasTrailingNewline, section: existing };

  if (lines.length > 0 && lines[lines.length - 1].trim() !== "") lines.push("");
  const headingLine = lines.length;
  lines.push(`## ${headingText}`, "");
  return {
    lines,
    eol,
    hasTrailingNewline,
    section: { kind, heading: headingText, headingLine, startLine: headingLine + 1, endLine: lines.length - 1 },
  };
}

function findBlockEndLine(lines: string[], lineIndex: number, sectionEndLine: number): number {
  const match = lines[lineIndex]?.match(/^(\s*)- /);
  if (!match) return lineIndex;
  const baseIndent = match[1].length;
  let end = lineIndex;
  for (let i = lineIndex + 1; i <= sectionEndLine; i += 1) {
    const next = lines[i];
    if (next.trim() === "") break;
    const childMatch = next.match(/^(\s*)- /);
    if (childMatch && childMatch[1].length > baseIndent) {
      end = i;
      continue;
    }
    break;
  }
  return end;
}

export function toggleOverviewTask(raw: string, lineIndex: number): string {
  const { lines, eol, hasTrailingNewline } = splitLinesPreservingStyle(raw);
  const line = lines[lineIndex];
  if (line === undefined) return raw;
  const match = line.match(CHECKBOX_LINE);
  if (!match) return raw;
  const nextMark = match[2].toLowerCase() === "x" ? " " : "x";
  lines[lineIndex] = `${match[1]}- [${nextMark}] ${match[3]}`;
  return joinLines(lines, eol, hasTrailingNewline);
}

export function updateOverviewTaskText(raw: string, lineIndex: number, nextText: string): string {
  const cleaned = nextText.replace(/\r?\n/g, " ").trim();
  if (!cleaned) return raw;
  const { lines, eol, hasTrailingNewline } = splitLinesPreservingStyle(raw);
  const line = lines[lineIndex];
  if (line === undefined) return raw;
  const match = line.match(CHECKBOX_LINE);
  if (!match) return raw;
  lines[lineIndex] = `${match[1]}- [${match[2]}] ${cleaned}`;
  return joinLines(lines, eol, hasTrailingNewline);
}

export function addOverviewTask(raw: string, text: string, parentLineIndex?: number): string {
  const cleaned = text.replace(/\r?\n/g, " ").trim();
  if (!cleaned) return raw;
  const { lines, eol, hasTrailingNewline, section } = ensureSection(raw, "overview", "速览");

  if (parentLineIndex !== undefined && lines[parentLineIndex] !== undefined) {
    const parentMatch = lines[parentLineIndex].match(CHECKBOX_LINE);
    if (parentMatch) {
      const childIndent = " ".repeat(parentMatch[1].length + 4);
      const blockEnd = findBlockEndLine(lines, parentLineIndex, section.endLine);
      lines.splice(blockEnd + 1, 0, `${childIndent}- [ ] ${cleaned}`);
      return joinLines(lines, eol, hasTrailingNewline);
    }
  }

  let insertAt = section.startLine;
  let hasTask = false;
  for (let i = section.startLine; i <= section.endLine; i += 1) {
    if (lines[i].startsWith("> ")) {
      insertAt = i + 1;
      continue;
    }
    if (CHECKBOX_LINE.test(lines[i])) {
      insertAt = i + 1;
      hasTask = true;
    }
  }
  if (!hasTask && insertAt === section.startLine && lines[insertAt]?.trim() !== "") {
    lines.splice(insertAt, 0, `- [ ] ${cleaned}`, "");
  } else if (!hasTask && lines[insertAt - 1]?.startsWith("> ")) {
    lines.splice(insertAt, 0, "", `- [ ] ${cleaned}`);
  } else {
    lines.splice(insertAt, 0, `- [ ] ${cleaned}`);
  }
  return joinLines(lines, eol, hasTrailingNewline);
}

export function deleteOverviewTask(raw: string, lineIndex: number): string {
  const { lines, eol, hasTrailingNewline } = splitLinesPreservingStyle(raw);
  const parsed = parseWeeklyMarkdown(raw);
  const section = parsed.sections.find((s) => s.kind === "overview");
  if (!section || lines[lineIndex] === undefined || !CHECKBOX_LINE.test(lines[lineIndex])) return raw;
  const end = findBlockEndLine(lines, lineIndex, section.endLine);
  lines.splice(lineIndex, end - lineIndex + 1);
  return joinLines(lines, eol, hasTrailingNewline);
}

export function updateWorkEntry(
  raw: string,
  entry: WorkEntry,
  update: { title: string; date?: string; bodyMarkdown: string },
): string {
  const { lines, eol, hasTrailingNewline } = splitLinesPreservingStyle(raw);
  const nextTitle = update.title.replace(/\r?\n/g, " ").trim();
  if (!nextTitle || lines[entry.lineIndex] === undefined) return raw;
  const nextDate = (update.date || "").replace(/\r?\n/g, " ").trim();
  const numPrefix = entry.number ? `${entry.number}. ` : "";
  const dateSuffix = nextDate ? `（${nextDate}）` : "";
  const heading = `### ${numPrefix}${nextTitle}${dateSuffix}`;
  const bodyLines = trimOuterBlankLines(update.bodyMarkdown.replace(/\r\n/g, "\n").split("\n"));
  const replacement = bodyLines ? [heading, "", ...bodyLines.split("\n")] : [heading];
  lines.splice(entry.lineIndex, entry.endLine - entry.lineIndex + 1, ...replacement);
  return joinLines(lines, eol, hasTrailingNewline);
}

export function addWorkEntry(
  raw: string,
  entry: { title: string; date?: string; bodyMarkdown: string },
): string {
  const nextTitle = entry.title.replace(/\r?\n/g, " ").trim();
  if (!nextTitle) return raw;
  const { lines, eol, hasTrailingNewline, section } = ensureSection(raw, "work", "实质工作");
  const parsed = parseWeeklyMarkdown(joinLines(lines, eol, hasTrailingNewline));
  const maxNum = parsed.workEntries.reduce((max, item) => {
    const top = Number.parseInt(item.number.split(".")[0] || "0", 10);
    return Number.isFinite(top) && top > max ? top : max;
  }, 0);
  const nextDate = (entry.date || "").replace(/\r?\n/g, " ").trim();
  const dateSuffix = nextDate ? `（${nextDate}）` : "";
  const heading = `### ${maxNum + 1}. ${nextTitle}${dateSuffix}`;
  const bodyLines = trimOuterBlankLines(entry.bodyMarkdown.replace(/\r\n/g, "\n").split("\n"));
  const block = bodyLines ? [heading, "", ...bodyLines.split("\n")] : [heading, "", "- "];

  const insertAt = findSectionInsertionIndex(lines, section);
  const needsLeadingBlank = insertAt > section.startLine && lines[insertAt - 1]?.trim() !== "";
  const needsTrailingBlank = insertAt < lines.length && lines[insertAt]?.trim() !== "";
  const toInsert = [
    ...(needsLeadingBlank ? [""] : []),
    ...block,
    ...(needsTrailingBlank ? [""] : []),
  ];
  lines.splice(insertAt, 0, ...toInsert);
  return joinLines(lines, eol, hasTrailingNewline);
}

function formatCarryOverLine(
  indent: string,
  fields: { title: string; reason: string; followUpDate?: string; followUpAction?: string },
): string {
  const title = fields.title.replace(/\r?\n/g, " ").trim();
  const reason = fields.reason.replace(/\r?\n/g, " ").trim().replace(/[；;]+$/, "").trim();
  const datePart = (fields.followUpDate || "").trim();
  const actionPart = (fields.followUpAction || "").replace(/\r?\n/g, " ").trim();
  const followText = [datePart, actionPart].filter(Boolean).join(" ");
  const parts = [`**${title}**`];
  if (reason) parts[0] = `${parts[0]}：${reason}`;
  if (followText) parts.push(`后续：${followText}`);
  return `${indent}- [ ] ${parts.join("；")}`;
}

export function updateCarryOverEntry(
  raw: string,
  lineIndex: number,
  fields: { title: string; reason: string; followUpDate?: string; followUpAction?: string },
): string {
  if (!fields.title.trim()) return raw;
  const { lines, eol, hasTrailingNewline } = splitLinesPreservingStyle(raw);
  const line = lines[lineIndex];
  if (line === undefined) return raw;
  const match = line.match(BULLET_LINE);
  if (!match) return raw;
  lines[lineIndex] = formatCarryOverLine(match[1], fields);
  return joinLines(lines, eol, hasTrailingNewline);
}

export function addCarryOverEntry(
  raw: string,
  fields: { title: string; reason: string; followUpDate?: string; followUpAction?: string },
): string {
  if (!fields.title.trim()) return raw;
  const { lines, eol, hasTrailingNewline, section } = ensureSection(raw, "carryover", "遗留工作");
  let insertAt = section.startLine;
  let hasItem = false;
  for (let i = section.startLine; i <= section.endLine; i += 1) {
    if (lines[i].startsWith("> ")) {
      insertAt = i + 1;
      continue;
    }
    if (BULLET_LINE.test(lines[i])) {
      insertAt = i + 1;
      hasItem = true;
    }
  }
  const formatted = formatCarryOverLine("", fields);
  if (!hasItem && lines[insertAt - 1]?.startsWith("> ")) {
    lines.splice(insertAt, 0, "", formatted);
  } else {
    lines.splice(insertAt, 0, formatted);
  }
  return joinLines(lines, eol, hasTrailingNewline);
}

export function removeCarryOverEntry(raw: string, lineIndex: number): string {
  const { lines, eol, hasTrailingNewline } = splitLinesPreservingStyle(raw);
  const parsed = parseWeeklyMarkdown(raw);
  const section = parsed.sections.find((s) => s.kind === "carryover");
  if (!section || lines[lineIndex] === undefined || !BULLET_LINE.test(lines[lineIndex])) return raw;
  const end = findBlockEndLine(lines, lineIndex, section.endLine);
  lines.splice(lineIndex, end - lineIndex + 1);
  return joinLines(lines, eol, hasTrailingNewline);
}

export function updateOtherSection(raw: string, nextBodyMarkdown: string): string {
  const { lines, eol, hasTrailingNewline, section } = ensureSection(raw, "other", "其他");
  const body = trimOuterBlankLines(nextBodyMarkdown.replace(/\r\n/g, "\n").split("\n"));
  const replacement = body ? ["", ...body.split("\n"), ""] : [""];
  lines.splice(section.startLine, section.endLine - section.startLine + 1, ...replacement);
  return joinLines(lines, eol, hasTrailingNewline);
}

const ALLOWED_ROOTS = new Set(["context", "strategy", "content", "audits", "reports"]);

/**
 * Resolve a Markdown link href into a project-relative Markdown file path
 * when it targets an editable workbench document, or return null for
 * external/anchor/non-Markdown links.
 */
export function resolveLocalMarkdownLink(href: string, documentPath?: string): string | null {
  const trimmed = href.trim();
  if (!trimmed || trimmed.startsWith("#") || /^(?:https?:)?\/\//i.test(trimmed) || /^(?:mailto|tel|javascript|data):/i.test(trimmed)) {
    return null;
  }

  const rawPath = trimmed.split(/[?#]/, 1)[0];
  if (!rawPath) return null;

  let decoded = rawPath;
  try {
    decoded = decodeURIComponent(rawPath);
  } catch {
    // Use rawPath as-is if percent decoding fails
  }

  const normalizedInput = decoded.replace(/\\/g, "/").replace(/^\/+/, "");
  const firstSegment = normalizedInput.split("/", 1)[0];
  const baseSegments = ALLOWED_ROOTS.has(firstSegment) || !documentPath
    ? []
    : documentPath.replace(/\\/g, "/").split("/").slice(0, -1);

  const stack = [...baseSegments];
  for (const segment of normalizedInput.split("/")) {
    if (!segment || segment === ".") continue;
    if (segment === "..") {
      if (stack.length === 0) return null;
      stack.pop();
      continue;
    }
    stack.push(segment);
  }

  if (stack.length === 0 || !ALLOWED_ROOTS.has(stack[0])) return null;
  const resolved = stack.join("/");
  if (/\.(?:md|markdown)$/i.test(resolved)) return resolved;
  const isReportArea = stack[0] === "reports" || (stack[0] === "content" && stack[1] === "reports");
  if (isReportArea && /\.html?$/i.test(resolved)) return resolved;
  return null;
}

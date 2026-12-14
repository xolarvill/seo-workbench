export type ViewName = "overview" | "timeline" | "owners" | "keywords" | "geo" | "pages" | "link-building" | "statistics" | "workflow" | "content" | "reports" | "audits" | "integrations" | "tutorials";

const SECTIONED_VIEWS: Partial<Record<ViewName, string>> = {
  keywords: "clusters",
  geo: "sheet",
  audits: "automation",
  content: "brief",
  reports: "weekly",
  integrations: "core",
};

export function appHref(view: ViewName, params: Record<string, string> = {}, section?: string) {
  const query = new URLSearchParams(params).toString();
  const path = section || SECTIONED_VIEWS[view];
  return `#/${view}${path ? `/${path}` : ""}${query ? `?${query}` : ""}`;
}

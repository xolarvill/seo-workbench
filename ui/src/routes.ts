export type ViewName = "overview" | "timeline" | "owners" | "keywords" | "pages" | "link-building" | "statistics" | "workflow" | "content" | "reports" | "audits" | "crawl" | "integrations" | "tutorials";

const SECTIONED_VIEWS: Partial<Record<ViewName, string>> = {
  keywords: "clusters",
  audits: "overview",
  content: "brief",
  reports: "weekly",
  integrations: "core",
};

export function appHref(view: ViewName, params: Record<string, string> = {}, section?: string) {
  const query = new URLSearchParams(params).toString();
  const path = section || SECTIONED_VIEWS[view];
  return `#/${view}${path ? `/${path}` : ""}${query ? `?${query}` : ""}`;
}

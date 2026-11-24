import type { Ga4Property, GscProperty } from "../../api/types";

export const MAX_GOOGLE_CREDENTIAL_BYTES = 128 * 1024;

export type InspectedGoogleCredential =
  | {
      ok: true;
      kind: "oauth";
      projectId?: string;
      suggestedProfile: string;
      payload: Record<string, unknown>;
    }
  | {
      ok: true;
      kind: "service_account";
      clientEmail: string;
      projectId?: string;
      suggestedProfile: string;
      payload: Record<string, unknown>;
    }
  | {
      ok: true;
      kind: "oauth_token";
      suggestedProfile: string;
      payload: Record<string, unknown>;
    }
  | {
      ok: false;
      reason: "web_oauth" | "invalid";
      message: string;
    };

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function sanitizeProfileBase(raw: string): string {
  const normalized = raw
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^[^a-zA-Z0-9]+/, "")
    .replace(/[._-]+$/, "");
  return normalized.slice(0, 56);
}

export function uniqueProfileName(base: string, existingProfiles: string[]): string {
  const clean = sanitizeProfileBase(base) || "default";
  const used = new Set(existingProfiles);
  if (!used.has(clean)) return clean;
  for (let suffix = 2; suffix < 1000; suffix += 1) {
    const candidate = `${clean.slice(0, 58)}-${suffix}`;
    if (!used.has(candidate)) return candidate;
  }
  return `${clean.slice(0, 50)}-${Date.now().toString(36)}`;
}

export function inspectGoogleCredentialJson(
  rawText: string,
  service: "gsc" | "ga4",
): InspectedGoogleCredential {
  if (new TextEncoder().encode(rawText).length > MAX_GOOGLE_CREDENTIAL_BYTES) {
    return {
      ok: false,
      reason: "invalid",
      message: "Credential file exceeds the 128 KB limit.",
    };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      reason: "invalid",
      message: "Credential file must contain valid JSON.",
    };
  }
  if (!isPlainObject(parsed)) {
    return {
      ok: false,
      reason: "invalid",
      message: "Credential file must contain one JSON object.",
    };
  }

  const hasServiceFields =
    parsed.type === "service_account" ||
    (typeof parsed.client_email === "string" &&
      typeof parsed.private_key === "string" &&
      !("refresh_token" in parsed));
  if (hasServiceFields) {
    const clientEmail = typeof parsed.client_email === "string" ? parsed.client_email.trim() : "";
    const privateKey = typeof parsed.private_key === "string" ? parsed.private_key : "";
    if (!clientEmail.includes("@") || !privateKey) {
      return {
        ok: false,
        reason: "invalid",
        message: "Service account JSON is missing client_email or private_key.",
      };
    }
    const projectId = typeof parsed.project_id === "string" && parsed.project_id.trim()
      ? parsed.project_id.trim()
      : undefined;
    const localPart = clientEmail.split("@")[0] || "";
    const fallback = service === "ga4" ? "ga4-service-account" : "service-account";
    return {
      ok: true,
      kind: "service_account",
      clientEmail,
      projectId,
      suggestedProfile: sanitizeProfileBase(localPart) || fallback,
      payload: parsed,
    };
  }

  if (isPlainObject(parsed.installed)) {
    const clientId = typeof parsed.installed.client_id === "string" ? parsed.installed.client_id.trim() : "";
    if (!clientId) {
      return {
        ok: false,
        reason: "invalid",
        message: "Desktop OAuth JSON is missing installed.client_id.",
      };
    }
    const projectId = typeof parsed.installed.project_id === "string" && parsed.installed.project_id.trim()
      ? parsed.installed.project_id.trim()
      : undefined;
    const base = projectId || (service === "ga4" ? "ga4" : "default");
    return {
      ok: true,
      kind: "oauth",
      projectId,
      suggestedProfile: sanitizeProfileBase(base) || (service === "ga4" ? "ga4" : "default"),
      payload: parsed,
    };
  }

  if (service === "ga4") {
    const token = parsed.access_token || parsed.token;
    const refreshToken = parsed.refresh_token;
    if (typeof token === "string" && token.length > 0 && typeof refreshToken === "string" && refreshToken.length > 0) {
      return {
        ok: true,
        kind: "oauth_token",
        suggestedProfile: "ga4",
        payload: parsed,
      };
    }
  }

  if (isPlainObject(parsed.web)) {
    return {
      ok: false,
      reason: "web_oauth",
      message:
        "This is a Web application OAuth file. In Google Cloud Console, create an OAuth client ID of type Desktop app and download its JSON instead.",
    };
  }

  return {
    ok: false,
    reason: "invalid",
    message:
      service === "ga4"
        ? "Select a Google Desktop OAuth JSON, a Service Account JSON, or an exported GA4 OAuth token JSON."
        : "Select a Google Desktop OAuth JSON or a Service Account JSON file.",
  };
}

export function gscPropertyCoversUrl(siteUrl: string, projectUrl?: string | null): boolean {
  if (!projectUrl) return true;
  let target: URL;
  try {
    target = new URL(projectUrl);
  } catch {
    return true;
  }
  if (siteUrl.startsWith("sc-domain:")) {
    const domain = siteUrl.slice("sc-domain:".length).trim().toLowerCase().replace(/\.+$/, "");
    const hostname = target.hostname.toLowerCase().replace(/\.+$/, "");
    return Boolean(domain) && (hostname === domain || hostname.endsWith(`.${domain}`));
  }
  let prefix: URL;
  try {
    prefix = new URL(siteUrl);
  } catch {
    return false;
  }
  if ((prefix.protocol !== "http:" && prefix.protocol !== "https:") || !prefix.hostname) {
    return false;
  }
  if (
    target.protocol.toLowerCase() !== prefix.protocol.toLowerCase() ||
    target.host.toLowerCase() !== prefix.host.toLowerCase()
  ) {
    return false;
  }
  const prefixPath = prefix.pathname || "/";
  const targetPath = target.pathname || "/";
  const trimmedPrefix = prefixPath === "/" ? "" : prefixPath.replace(/\/+$/, "");
  return targetPath === trimmedPrefix || targetPath.startsWith(prefixPath);
}

export function pickBestGscProperty(
  properties: GscProperty[],
  projectUrl?: string | null,
  currentBound?: string | null,
): string {
  if (currentBound && properties.some((item) => item.site_url === currentBound)) {
    return currentBound;
  }
  const covering = properties.filter((item) => gscPropertyCoversUrl(item.site_url, projectUrl));
  const domainMatch = covering.find((item) => item.site_url.startsWith("sc-domain:"));
  return domainMatch?.site_url || covering[0]?.site_url || properties[0]?.site_url || "";
}

export function pickBestGa4Property(
  properties: Ga4Property[],
  projectUrl?: string | null,
  projectName?: string | null,
  currentBound?: string | null,
): string {
  if (currentBound && properties.some((item) => item.property_id === currentBound)) {
    return currentBound;
  }
  const tokens: string[] = [];
  if (projectName) {
    const cleaned = projectName.trim().toLowerCase();
    if (cleaned.length >= 2) tokens.push(cleaned);
    for (const part of cleaned.split(/\s+/)) {
      if (part.length >= 3) tokens.push(part);
    }
  }
  if (projectUrl) {
    try {
      const host = new URL(projectUrl).hostname.replace(/^www\./i, "").toLowerCase();
      if (host) {
        tokens.push(host);
        const root = host.split(".")[0];
        if (root && root.length >= 3) tokens.push(root);
      }
    } catch {
      // Ignore malformed project URL.
    }
  }
  if (tokens.length) {
    const matched = properties.find((item) => {
      const label = `${item.display_name} ${item.account_name}`.toLowerCase();
      return tokens.some((token) => label.includes(token));
    });
    if (matched) return matched.property_id;
  }
  return properties[0]?.property_id || "";
}

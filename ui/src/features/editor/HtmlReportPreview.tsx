import { useEffect, useId, useMemo } from "react";

import styles from "./HtmlReportPreview.module.css";

type HtmlReportPreviewProps = {
  content: string;
  fontSize?: number;
  title?: string;
  onLocalLink?: (href: string) => boolean;
};

const REPORT_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data: blob:; font-src data:;";

function buildTokensCss(fontSize: number): string {
  return `
:root {
  --canvas: #ffffff;
  --surface: #ffffff;
  --surface-soft: #f2f4f7;
  --separator: #eaecf0;
  --separator-strong: #d0d5dd;
  --graphite: #101828;
  --ink: #1d2939;
  --ink-muted: #475467;
  --muted: #667085;
  --muted-soft: #98a2b3;
  --primary: #245fce;
  --primary-dark: #1d4fa8;
  --primary-wash: #f2f6ff;
  --success: #10b981;
  --success-dark: #047857;
  --success-wash: #ecfdf5;
  --warning: #f59e0b;
  --warning-dark: #b45309;
  --warning-wash: #fffbeb;
  --danger: #ef4444;
  --danger-dark: #b91c1c;
  --danger-wash: #fef2f2;
  --info: #3b92f6;
  --info-dark: #1d4ed8;
  --info-wash: #eff6ff;
  --font-ui: "Archivo", "PingFang SC", "Noto Sans CJK SC", system-ui, sans-serif;
  --font-serif: "Source Serif 4", Charter, Georgia, serif;
  --font-mono: "Azeret Mono", ui-monospace, monospace;
  --radius-4: 4px;
  --radius-6: 6px;
  --radius-card: 8px;
  --md-font-size: ${fontSize}px;
  --background: var(--canvas);
  --card: var(--surface);
  --border: var(--separator-strong);
  --card-border: var(--separator);
  --foreground: var(--ink);
  --muted-foreground: var(--muted);
  --link: var(--primary-dark);
  --error: var(--danger);
  --primary-foreground: #ffffff;
  --secondary: var(--surface-soft);
  --secondary-foreground: var(--ink);
}
*, *::before, *::after { box-sizing: border-box; }
html, body {
  margin: 0;
  background: var(--surface);
  color: var(--ink);
  font-family: var(--font-ui);
  font-size: var(--md-font-size, 15px);
  line-height: 1.65;
  -webkit-font-smoothing: antialiased;
}
body {
  padding: 28px clamp(20px, 4vw, 56px) 64px;
}
h1, h2, h3 {
  font-family: var(--font-serif);
  color: var(--ink);
  line-height: 1.2;
}
a { color: var(--primary-dark); }
code, pre { font-family: var(--font-mono); }
`;
}

export function buildHtmlReportSrcDoc(markup: string, fontSize: number, instanceId: string): string {
  const headInjection = `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${REPORT_CSP}"><style data-workbench-base>${buildTokensCss(fontSize)}</style>`;
  const linkBridgeScript = `<script>
(function(){
  var id = ${JSON.stringify(instanceId)};
  document.addEventListener("click", function(event) {
    var target = event.target && event.target.closest ? event.target.closest("a[href]") : null;
    if (!target || target.hasAttribute("download")) return;
    var href = (target.getAttribute("href") || "").trim();
    if (!href || href.charAt(0) === "#" || /^(?:https?:|mailto:|tel:|javascript:|data:|blob:|\\/\\/)/i.test(href)) return;
    if (/\\.(?:md|markdown|html?)(?:[?#].*)?$/i.test(href) && window.parent) {
      event.preventDefault();
      window.parent.postMessage({ type: "seo-workbench-report-link", id: id, href: href }, "*");
    }
  });
})();
<\/script>`;

  const trimmed = markup.trim();
  if (/<html[\s>]/i.test(trimmed)) {
    let doc = trimmed;
    if (/<head[\s>]/i.test(doc)) {
      doc = doc.replace(/<head[^>]*>/i, (match) => `${match}\n${headInjection}`);
    } else {
      doc = doc.replace(/<html[^>]*>/i, (match) => `${match}\n<head>${headInjection}</head>`);
    }
    if (/<\/body>/i.test(doc)) {
      return doc.replace(/<\/body>/i, `${linkBridgeScript}\n</body>`);
    }
    return `${doc}\n${linkBridgeScript}`;
  }
  return `<!DOCTYPE html><html><head>${headInjection}</head><body>${trimmed}${linkBridgeScript}</body></html>`;
}

export function HtmlReportPreview({ content, fontSize = 14, title = "HTML report", onLocalLink }: HtmlReportPreviewProps) {
  const instanceId = useId();
  const srcDoc = useMemo(() => buildHtmlReportSrcDoc(content, fontSize, instanceId), [content, fontSize, instanceId]);

  useEffect(() => {
    if (!onLocalLink) return;
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: unknown; id?: unknown; href?: unknown } | null;
      if (
        data &&
        data.type === "seo-workbench-report-link" &&
        data.id === instanceId &&
        typeof data.href === "string"
      ) {
        onLocalLink(data.href);
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [instanceId, onLocalLink]);

  return (
    <iframe
      title={title}
      sandbox="allow-scripts allow-popups allow-downloads"
      srcDoc={srcDoc}
      className={styles.frame}
    />
  );
}

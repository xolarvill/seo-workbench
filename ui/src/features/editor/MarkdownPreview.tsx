import { isValidElement, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import styles from "./MarkdownWorkspace.module.css";
import { RichChartBlock } from "./rich/RichChartBlock";
import { RichMermaidBlock } from "./rich/RichMermaidBlock";

type MarkdownPreviewProps = {
  content: string;
  documentPath?: string;
  onLocalLink?: (href: string) => boolean;
  projectId?: string;
};

type RichLanguage = "mermaid" | "chart";

function imageSource(src: string | undefined, projectId: string | undefined, documentPath: string | undefined) {
  if (!src || !projectId || !documentPath || /^(?:https?:|data:|blob:|\/\/)/i.test(src)) return src;
  const params = new URLSearchParams({ source: src, document: documentPath });
  return `/api/v1/projects/${encodeURIComponent(projectId)}/media?${params.toString()}`;
}

function extractText(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(extractText).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) return extractText(node.props.children);
  return "";
}

function extractRichBlock(children: ReactNode): { lang: RichLanguage; raw: string } | null {
  const items = Array.isArray(children) ? children : [children];
  const codeNode = items.find((item) => isValidElement<{ className?: string; children?: ReactNode }>(item));
  if (!codeNode || !isValidElement<{ className?: string; children?: ReactNode }>(codeNode)) return null;
  const className = String(codeNode.props.className || "");
  const match = /\blanguage-(mermaid|chart)\b/.exec(className);
  if (!match) return null;
  const raw = extractText(codeNode.props.children).replace(/\n$/, "");
  return { lang: match[1] as RichLanguage, raw };
}

export function MarkdownPreview({ content, documentPath, onLocalLink, projectId }: MarkdownPreviewProps) {
  return (
    <article className={styles.preview}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          pre: ({ children }) => {
            const rich = extractRichBlock(children);
            if (!rich) return <pre>{children}</pre>;
            if (rich.lang === "mermaid") {
              return <RichMermaidBlock raw={rich.raw} />;
            }
            return <RichChartBlock raw={rich.raw} projectId={projectId} documentPath={documentPath} />;
          },
          a: ({ href, children }) => {
            const external = Boolean(href && /^(?:https?:)?\/\//.test(href));
            return (
              <a
                href={href}
                target={external ? "_blank" : undefined}
                rel={external ? "noreferrer" : undefined}
                onClick={(event) => {
                  if (href && onLocalLink?.(href)) event.preventDefault();
                }}
              >
                {children}
              </a>
            );
          },
          img: ({ src, alt, title }) => <img src={imageSource(src, projectId, documentPath)} alt={alt || ""} title={title} loading="lazy" decoding="async" />,
          table: ({ children }) => <div className={styles.tableScroll}><table>{children}</table></div>,
          h1: ({ children }) => <h1 data-content-heading>{children}</h1>,
          h2: ({ children }) => <h2 data-content-heading>{children}</h2>,
        }}
      >{content}</ReactMarkdown>
    </article>
  );
}

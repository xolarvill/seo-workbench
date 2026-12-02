import { Fragment } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import { resolveLocalMarkdownLink } from "../editor/markdownLinks";

type Props = {
  text: string;
  documentPath?: string;
  onOpenFile?: (path: string) => void;
};

export function InlineMarkdown({ text, documentPath, onOpenFile }: Props) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      allowedElements={["p", "strong", "em", "code", "a", "del"]}
      unwrapDisallowed
      components={{
        p: ({ children }) => <Fragment>{children}</Fragment>,
        a: ({ href, children }) => {
          const localTarget = href ? resolveLocalMarkdownLink(href, documentPath) : null;
          if (localTarget && onOpenFile) {
            return (
              <a
                href={href}
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  onOpenFile(localTarget);
                }}
              >
                {children}
              </a>
            );
          }
          const external = Boolean(href && /^(?:https?:)?\/\//.test(href));
          return (
            <a
              href={href}
              target={external ? "_blank" : undefined}
              rel={external ? "noreferrer" : undefined}
              onClick={(event) => event.stopPropagation()}
            >
              {children}
            </a>
          );
        },
      }}
    >
      {text}
    </ReactMarkdown>
  );
}

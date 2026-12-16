import { useEffect, useId, useState } from "react";

import { RichBlockFallback } from "./RichBlockFallback";
import styles from "./RichMermaidBlock.module.css";

type Props = {
  raw: string;
};

let renderSeq = 0;

export function RichMermaidBlock({ raw }: Props) {
  const baseId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const [svg, setSvg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const source = raw.trim();

  useEffect(() => {
    if (!source) {
      setError("Mermaid diagram block is empty.");
      setSvg(null);
      return;
    }

    let cancelled = false;
    setError(null);
    setSvg(null);
    const renderId = `mermaid-${baseId}-${++renderSeq}`;

    import("mermaid")
      .then(async (mod) => {
        const mermaid = mod.default ?? (mod as unknown as { initialize: Function; render: Function });
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: "strict",
          theme: "base",
          themeVariables: {
            primaryColor: "#f2f6ff",
            primaryTextColor: "#1d2939",
            primaryBorderColor: "#245fce",
            lineColor: "#667085",
            secondaryColor: "#f2f4f7",
            tertiaryColor: "#ffffff",
            fontFamily: '"Archivo", "PingFang SC", "Noto Sans CJK SC", system-ui, sans-serif',
          },
        });
        const rendered = await mermaid.render(renderId, source);
        if (!cancelled) {
          setSvg(rendered.svg);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to render Mermaid diagram.");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [baseId, source]);

  if (error) {
    return <RichBlockFallback kind="mermaid" error={error} raw={raw} />;
  }

  return (
    <section className={styles.mermaid} aria-label="Mermaid diagram">
      {svg ? (
        <div className={styles.canvas} dangerouslySetInnerHTML={{ __html: svg }} />
      ) : (
        <div className={styles.loading}>Rendering diagram...</div>
      )}
    </section>
  );
}

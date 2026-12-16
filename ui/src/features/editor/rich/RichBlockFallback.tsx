import { AlertTriangle } from "lucide-react";
import { useState } from "react";

import styles from "./RichBlockFallback.module.css";

type Props = {
  kind: string;
  error: string;
  raw: string;
};

export function RichBlockFallback({ kind, error, raw }: Props) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className={styles.fallback} role="region" aria-label={`${kind} block fallback`}>
      <div className={styles.header}>
        <div className={styles.message}>
          <AlertTriangle aria-hidden="true" size={14} />
          <span className={styles.kind}>{kind}</span>
          <span>{error}</span>
        </div>
        <button
          type="button"
          className={styles.toggle}
          aria-expanded={expanded}
          onClick={() => setExpanded((prev) => !prev)}
        >
          {expanded ? "Hide source" : "View source"}
        </button>
      </div>
      {expanded ? (
        <pre className={styles.raw}>
          <code>{raw}</code>
        </pre>
      ) : null}
    </div>
  );
}

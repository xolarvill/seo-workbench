export type JsonParseResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

/** Parse a JSON code fence safely without throwing into the Markdown tree. */
export function parseJsonBlock<T>(raw: string): JsonParseResult<T> {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: "Block is empty; expected a JSON specification." };
  }
  try {
    const parsed = JSON.parse(trimmed) as T;
    if (parsed === null || typeof parsed !== "object") {
      return { ok: false, error: "Expected a JSON object specification." };
    }
    return { ok: true, value: parsed };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Invalid JSON syntax.",
    };
  }
}

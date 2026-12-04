export type HighlightNodes = Record<string, unknown>[];

export type HighlightRequest = { id: number; code: string; language: string };

/** `nodes: null` means "render as plain text"; `failed` means "highlight on the main thread instead". */
export type HighlightResponse = {
  id: number;
  nodes: HighlightNodes | null;
  failed?: boolean;
};

type Resolve = (response: HighlightResponse | null) => void;

let worker: Worker | null | undefined;
let nextId = 0;
const pending = new Map<number, Resolve>();

function failAll() {
  for (const resolve of pending.values()) resolve(null);
  pending.clear();
}

function getWorker(): Worker | null {
  if (worker !== undefined) return worker;
  if (typeof Worker === "undefined") return (worker = null);

  try {
    worker = new Worker(new URL("./highlight.worker.ts", import.meta.url), {
      type: "module",
    });
  } catch {
    return (worker = null);
  }

  worker.onmessage = (event: MessageEvent<HighlightResponse>) => {
    const resolve = pending.get(event.data.id);
    pending.delete(event.data.id);
    resolve?.(event.data);
  };
  worker.onerror = () => {
    worker?.terminate();
    worker = null;
    failAll();
  };
  return worker;
}

/**
 * Tokenizes `code` with Prism off the main thread.
 * Resolves to null when no worker is available; callers fall back to main-thread highlighting.
 */
export function highlightInWorker(
  code: string,
  language: string
): Promise<HighlightResponse | null> {
  const w = getWorker();
  if (!w) return Promise.resolve(null);

  const id = nextId++;
  return new Promise((resolve) => {
    pending.set(id, resolve);
    w.postMessage({ id, code, language } satisfies HighlightRequest);
  });
}

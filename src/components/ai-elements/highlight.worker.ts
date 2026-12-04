/// <reference lib="webworker" />

import refractor from "refractor/core";
import { PRISM_LANGUAGES } from "./prism-languages";
import type { HighlightRequest, HighlightResponse } from "./highlight-client";

for (const language of PRISM_LANGUAGES) {
  refractor.register(language);
}

self.onmessage = (event: MessageEvent<HighlightRequest>) => {
  const { id, code, language } = event.data;
  let response: HighlightResponse;
  try {
    response = refractor.registered(language)
      ? { id, nodes: refractor.highlight(code, language) }
      : { id, nodes: null };
  } catch {
    // e.g. Prism's markup entity hook decodes via `document`, which workers lack.
    response = { id, nodes: null, failed: true };
  }
  self.postMessage(response);
};

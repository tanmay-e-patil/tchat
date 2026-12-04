const FENCE_OPEN_RE = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const BACKTICK_CLOSE_RE = /^ {0,3}(`{3,})[ \t]*$/;
const TILDE_CLOSE_RE = /^ {0,3}(~{3,})[ \t]*$/;

/**
 * Split markdown into top-level renderable blocks on blank lines (`\n\n+`)
 * outside fenced code blocks (``` or ~~~) and outside display math blocks ($$).
 *
 * Joining the returned blocks with `\n\n` preserves markdown semantics while
 * letting each completed block be memoized independently during streaming.
 */
export function splitMarkdownIntoBlocks(markdown: string): string[] {
  if (!markdown || markdown.trim().length === 0) {
    return [];
  }

  const lines = markdown.split(/\r?\n/);
  const blocks: string[] = [];
  let currentLines: string[] = [];

  let fenceChar: "`" | "~" | null = null;
  let fenceLength = 0;
  let inMathBlock = false;

  const flush = () => {
    if (currentLines.length === 0) return;
    const block = currentLines.join("\n");
    if (block.trim().length > 0) {
      blocks.push(block);
    }
    currentLines = [];
  };

  for (const line of lines) {
    if (fenceChar !== null) {
      currentLines.push(line);
      const closeRe =
        fenceChar === "`" ? BACKTICK_CLOSE_RE : TILDE_CLOSE_RE;
      const closeMatch = closeRe.exec(line);
      if (closeMatch && closeMatch[1].length >= fenceLength) {
        fenceChar = null;
        fenceLength = 0;
      }
      continue;
    }

    const trimmed = line.trim();

    if (inMathBlock) {
      currentLines.push(line);
      if (trimmed === "$$" || trimmed.endsWith("$$")) {
        inMathBlock = false;
      }
      continue;
    }

    if (trimmed.length === 0) {
      flush();
      continue;
    }

    const fenceMatch = FENCE_OPEN_RE.exec(line);
    if (fenceMatch) {
      const marker = fenceMatch[1];
      const info = fenceMatch[2];
      const char = marker[0] as "`" | "~";
      if (char === "~" || !info.includes("`")) {
        fenceChar = char;
        fenceLength = marker.length;
        currentLines.push(line);
        continue;
      }
    }

    if (trimmed.startsWith("$$")) {
      currentLines.push(line);
      const isSingleLine = trimmed.length >= 4 && trimmed.endsWith("$$");
      if (!isSingleLine) {
        inMathBlock = true;
      }
      continue;
    }

    currentLines.push(line);
  }

  flush();
  return blocks;
}

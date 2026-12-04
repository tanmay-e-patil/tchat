import { describe, expect, test } from "bun:test";
import { splitMarkdownIntoBlocks } from "./markdown-blocks";

describe("splitMarkdownIntoBlocks", () => {
  test("returns empty array for empty or whitespace-only input", () => {
    expect(splitMarkdownIntoBlocks("")).toEqual([]);
    expect(splitMarkdownIntoBlocks("   ")).toEqual([]);
    expect(splitMarkdownIntoBlocks("\n\n  \t \n")).toEqual([]);
  });

  test("splits plain paragraphs on blank lines", () => {
    const md = "First paragraph.\n\nSecond paragraph.\n\n\nThird paragraph.";
    expect(splitMarkdownIntoBlocks(md)).toEqual([
      "First paragraph.",
      "Second paragraph.",
      "Third paragraph.",
    ]);
  });

  test("preserves fenced backtick code blocks containing blank lines", () => {
    const md = [
      "Intro paragraph.",
      "",
      "```ts",
      "const a = 1;",
      "",
      "const b = 2;",
      "```",
      "",
      "Outro paragraph.",
    ].join("\n");

    const blocks = splitMarkdownIntoBlocks(md);
    expect(blocks).toEqual([
      "Intro paragraph.",
      "```ts\nconst a = 1;\n\nconst b = 2;\n```",
      "Outro paragraph.",
    ]);
    expect(blocks.join("\n\n")).toBe(md);
  });

  test("preserves tilde fenced code blocks and longer closing fences", () => {
    const md = [
      "~~~~markdown",
      "```",
      "nested fence",
      "",
      "still inside tilde block",
      "```",
      "~~~~",
      "",
      "After tilde block.",
    ].join("\n");

    expect(splitMarkdownIntoBlocks(md)).toEqual([
      "~~~~markdown\n```\nnested fence\n\nstill inside tilde block\n```\n~~~~",
      "After tilde block.",
    ]);
  });

  test("preserves display math blocks ($$) containing blank lines", () => {
    const md = [
      "Before math.",
      "",
      "$$",
      "x = 1",
      "",
      "y = 2",
      "$$",
      "",
      "After math.",
    ].join("\n");

    const blocks = splitMarkdownIntoBlocks(md);
    expect(blocks).toEqual([
      "Before math.",
      "$$\nx = 1\n\ny = 2\n$$",
      "After math.",
    ]);
    expect(blocks.join("\n\n")).toBe(md);
  });

  test("handles single-line display math without swallowing following blocks", () => {
    const md = "First.\n\n$$a^2 + b^2 = c^2$$\n\nSecond.";
    expect(splitMarkdownIntoBlocks(md)).toEqual([
      "First.",
      "$$a^2 + b^2 = c^2$$",
      "Second.",
    ]);
  });

  test("keeps unclosed streaming code fence in a single trailing block", () => {
    const md = [
      "Here is some code:",
      "",
      "```python",
      "def foo():",
      "",
      "    return 42",
    ].join("\n");

    expect(splitMarkdownIntoBlocks(md)).toEqual([
      "Here is some code:",
      "```python\ndef foo():\n\n    return 42",
    ]);
  });

  test("splits headings, lists, and paragraphs cleanly", () => {
    const md = [
      "# Title",
      "",
      "- item one",
      "- item two",
      "  - nested item",
      "",
      "## Section",
      "Immediate line under heading.",
    ].join("\n");

    const blocks = splitMarkdownIntoBlocks(md);
    expect(blocks).toEqual([
      "# Title",
      "- item one\n- item two\n  - nested item",
      "## Section\nImmediate line under heading.",
    ]);
    expect(blocks.join("\n\n")).toBe(md);
  });

  test("does not treat inline triple backticks as an opening code fence", () => {
    const md = "```inline code```\n\nNext paragraph.";
    expect(splitMarkdownIntoBlocks(md)).toEqual([
      "```inline code```",
      "Next paragraph.",
    ]);
  });
});

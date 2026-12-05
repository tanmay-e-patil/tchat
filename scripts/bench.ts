import { splitMarkdownIntoBlocks } from "../src/lib/chat/markdown-blocks";
import { groupThreadsByDate } from "../src/app/(chats)/_components/thread-groups";
import { parseLimitError } from "../src/lib/usage/contract";
import type { DrizzleChat } from "../src/lib/db/schema";

interface BenchResult {
  name: string;
  iterations: number;
  meanUs: number;
  p95Us: number;
  p99Us: number;
  opsPerSec: number;
  bytesPerOp: number;
}

function runBench(
  name: string,
  iterations: number,
  fn: () => unknown
): BenchResult {
  // Warmup
  for (let i = 0; i < Math.min(200, Math.floor(iterations / 5)); i++) {
    fn();
  }

  Bun.gc(true);
  const heapBefore = process.memoryUsage().heapUsed;
  const samples = new Float64Array(iterations);

  const totalStart = performance.now();
  for (let i = 0; i < iterations; i++) {
    const t0 = performance.now();
    fn();
    samples[i] = (performance.now() - t0) * 1000; // microseconds
  }
  const totalMs = performance.now() - totalStart;
  const heapAfter = process.memoryUsage().heapUsed;

  const sorted = Array.from(samples).sort((a, b) => a - b);
  const p95Us = sorted[Math.floor(sorted.length * 0.95)] ?? 0;
  const p99Us = sorted[Math.floor(sorted.length * 0.99)] ?? 0;
  const meanUs = (totalMs * 1000) / iterations;
  const opsPerSec = Math.round((iterations / totalMs) * 1000);
  const bytesPerOp = Math.max(0, Math.round((heapAfter - heapBefore) / iterations));

  return { name, iterations, meanUs, p95Us, p99Us, opsPerSec, bytesPerOp };
}

const sampleMarkdown = [
  "# Architecture Overview",
  "",
  "This response tests **streaming markdown** with inline code `splitMarkdownIntoBlocks()` and links.",
  "",
  "```typescript",
  "export async function fetchPage(cursor: string | null) {",
  "  const res = await fetch(`/api/chat/list?cursor=${cursor ?? ''}`);",
  "  return res.json();",
  "}",
  "```",
  "",
  "$$",
  "\\int_{0}^{\\infty} e^{-x^2} dx = \\frac{\\sqrt{\\pi}}{2}",
  "$$",
  "",
  "- Keyset pagination preserves microsecond ordering",
  "- Quota checks are atomic via Postgres CTEs",
  "- Markdown blocks stay memoized while streaming",
].join("\n");

const now = new Date("2026-12-05T12:00:00.000Z");
const sampleChats: DrizzleChat[] = Array.from({ length: 200 }, (_, i) => ({
  id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
  title: `Conversation #${i} about Postgres and Next.js`,
  userId: "dev-user-tchat",
  createdAt: new Date(now.getTime() - i * 6 * 3600_000),
  updatedAt: new Date(now.getTime() - i * 6 * 3600_000),
}));

const sampleLimitPayload = JSON.stringify({
  code: "USAGE_LIMIT_EXCEEDED",
  message: "Free plan daily limit reached.",
  limit: 5,
  retryAfter: 3600,
  resetAt: "2026-12-06T17:00:00.000Z",
});

const results: BenchResult[] = [
  runBench("splitMarkdownIntoBlocks (rich doc)", 5_000, () =>
    splitMarkdownIntoBlocks(sampleMarkdown)
  ),
  runBench("groupThreadsByDate (200 threads)", 2_000, () =>
    groupThreadsByDate(sampleChats, now)
  ),
  runBench("parseLimitError (429 JSON)", 20_000, () =>
    parseLimitError(sampleLimitPayload)
  ),
];

console.log("\nTChat Microbenchmarks");
console.log("=".repeat(92));
console.log(
  `${"Benchmark".padEnd(40)} ${"ops/s".padStart(10)} ${"mean µs".padStart(10)} ${"p95 µs".padStart(10)} ${"p99 µs".padStart(10)} ${"B/op".padStart(8)}`
);
console.log("-".repeat(92));
for (const r of results) {
  console.log(
    `${r.name.padEnd(40)} ${String(r.opsPerSec).padStart(10)} ${r.meanUs.toFixed(1).padStart(10)} ${r.p95Us.toFixed(1).padStart(10)} ${r.p99Us.toFixed(1).padStart(10)} ${String(r.bytesPerOp).padStart(8)}`
  );
}
console.log("=".repeat(92));

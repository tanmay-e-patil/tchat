import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const NEXT_STATIC_DIR = path.resolve(process.cwd(), ".next/static");

// Budgets in KiB (gzipped)
const MAX_TOTAL_JS_GZIP_KB = Number(process.env.BUDGET_TOTAL_JS_GZIP_KB ?? 750);
const MAX_SINGLE_JS_GZIP_KB = Number(
  process.env.BUDGET_SINGLE_JS_GZIP_KB ?? 180
);
const MAX_TOTAL_CSS_GZIP_KB = Number(process.env.BUDGET_TOTAL_CSS_GZIP_KB ?? 35);

function walkFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      results.push(...walkFiles(full));
    } else if (st.isFile()) {
      results.push(full);
    }
  }
  return results;
}

function measure(files: string[]) {
  let rawBytes = 0;
  let gzipBytes = 0;
  let largest = { file: "", rawBytes: 0, gzipBytes: 0 };

  for (const file of files) {
    const buf = readFileSync(file);
    const gz = Bun.gzipSync(buf);
    rawBytes += buf.byteLength;
    gzipBytes += gz.byteLength;
    if (gz.byteLength > largest.gzipBytes) {
      largest = {
        file: path.relative(NEXT_STATIC_DIR, file),
        rawBytes: buf.byteLength,
        gzipBytes: gz.byteLength,
      };
    }
  }
  return { count: files.length, rawBytes, gzipBytes, largest };
}

function kb(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KiB`;
}

if (!existsSync(NEXT_STATIC_DIR)) {
  console.error(
    `[bundle-budget] Missing ${NEXT_STATIC_DIR}. Run 'bun run build' first.`
  );
  process.exit(1);
}

const allFiles = walkFiles(NEXT_STATIC_DIR);
const jsStats = measure(allFiles.filter((f) => f.endsWith(".js")));
const cssStats = measure(allFiles.filter((f) => f.endsWith(".css")));

console.log("\nTChat Frontend Bundle Budget");
console.log("=".repeat(72));
console.log(
  `JS chunks (${jsStats.count}):  raw ${kb(jsStats.rawBytes)} | gzip ${kb(jsStats.gzipBytes)} (budget: ${MAX_TOTAL_JS_GZIP_KB} KiB)`
);
console.log(
  `Largest JS:      ${jsStats.largest.file} -> raw ${kb(jsStats.largest.rawBytes)} | gzip ${kb(jsStats.largest.gzipBytes)} (budget: ${MAX_SINGLE_JS_GZIP_KB} KiB)`
);
console.log(
  `CSS files (${cssStats.count}):  raw ${kb(cssStats.rawBytes)} | gzip ${kb(cssStats.gzipBytes)} (budget: ${MAX_TOTAL_CSS_GZIP_KB} KiB)`
);
console.log("=".repeat(72));

const failures: string[] = [];
if (jsStats.gzipBytes / 1024 > MAX_TOTAL_JS_GZIP_KB) {
  failures.push(
    `Total JS gzip ${kb(jsStats.gzipBytes)} exceeds ${MAX_TOTAL_JS_GZIP_KB} KiB`
  );
}
if (jsStats.largest.gzipBytes / 1024 > MAX_SINGLE_JS_GZIP_KB) {
  failures.push(
    `Largest JS chunk ${jsStats.largest.file} (${kb(jsStats.largest.gzipBytes)}) exceeds ${MAX_SINGLE_JS_GZIP_KB} KiB`
  );
}
if (cssStats.gzipBytes / 1024 > MAX_TOTAL_CSS_GZIP_KB) {
  failures.push(
    `Total CSS gzip ${kb(cssStats.gzipBytes)} exceeds ${MAX_TOTAL_CSS_GZIP_KB} KiB`
  );
}

if (failures.length > 0) {
  console.error("\n[bundle-budget] FAILED:");
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}

console.log("[bundle-budget] PASS");

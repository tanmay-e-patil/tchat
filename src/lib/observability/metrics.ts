const startedAt = Date.now();

interface MetricState {
  healthzChecks: { ok: number; error: number };
  chatListQueries: { ok: number; error: number };
  chatListDurationsMs: number[];
  chatRequests: { ok: number; error: number };
}

const MAX_SAMPLES = 500;

const globalForMetrics = globalThis as unknown as {
  __tchatMetrics?: MetricState;
};

function state(): MetricState {
  if (!globalForMetrics.__tchatMetrics) {
    globalForMetrics.__tchatMetrics = {
      healthzChecks: { ok: 0, error: 0 },
      chatListQueries: { ok: 0, error: 0 },
      chatListDurationsMs: [],
      chatRequests: { ok: 0, error: 0 },
    };
  }
  return globalForMetrics.__tchatMetrics;
}

export function recordHealthz(ok: boolean): void {
  const s = state();
  if (ok) s.healthzChecks.ok += 1;
  else s.healthzChecks.error += 1;
}

export function recordChatListQuery(ok: boolean, durationMs: number): void {
  const s = state();
  if (ok) s.chatListQueries.ok += 1;
  else s.chatListQueries.error += 1;
  s.chatListDurationsMs.push(durationMs);
  if (s.chatListDurationsMs.length > MAX_SAMPLES) {
    s.chatListDurationsMs.shift();
  }
}

export function recordChatRequest(ok: boolean): void {
  const s = state();
  if (ok) s.chatRequests.ok += 1;
  else s.chatRequests.error += 1;
}

function percentile(samples: number[], p: number): number {
  if (samples.length === 0) return 0;
  const sorted = [...samples].sort((a, b) => a - b);
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)
  );
  return Number(sorted[idx].toFixed(3));
}

export function getMetricsSnapshot() {
  const s = state();
  const mem = process.memoryUsage();
  return {
    uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
    healthz: { ...s.healthzChecks },
    chatList: {
      ...s.chatListQueries,
      samples: s.chatListDurationsMs.length,
      p50Ms: percentile(s.chatListDurationsMs, 50),
      p95Ms: percentile(s.chatListDurationsMs, 95),
      p99Ms: percentile(s.chatListDurationsMs, 99),
    },
    chatRequests: { ...s.chatRequests },
    memoryBytes: {
      rss: mem.rss,
      heapUsed: mem.heapUsed,
      heapTotal: mem.heapTotal,
    },
  };
}

export function renderPrometheusMetrics(): string {
  const snap = getMetricsSnapshot();
  const lines = [
    "# HELP tchat_uptime_seconds Process uptime in seconds.",
    "# TYPE tchat_uptime_seconds gauge",
    `tchat_uptime_seconds ${snap.uptimeSeconds}`,
    "# HELP tchat_healthz_checks_total Total healthz checks by status.",
    "# TYPE tchat_healthz_checks_total counter",
    `tchat_healthz_checks_total{status="ok"} ${snap.healthz.ok}`,
    `tchat_healthz_checks_total{status="error"} ${snap.healthz.error}`,
    "# HELP tchat_chat_list_queries_total Total listChats queries by status.",
    "# TYPE tchat_chat_list_queries_total counter",
    `tchat_chat_list_queries_total{status="ok"} ${snap.chatList.ok}`,
    `tchat_chat_list_queries_total{status="error"} ${snap.chatList.error}`,
    "# HELP tchat_chat_list_duration_ms_p95 Recent p95 latency of listChats in milliseconds.",
    "# TYPE tchat_chat_list_duration_ms_p95 gauge",
    `tchat_chat_list_duration_ms_p95 ${snap.chatList.p95Ms}`,
    "# HELP tchat_chat_list_duration_ms_p99 Recent p99 latency of listChats in milliseconds.",
    "# TYPE tchat_chat_list_duration_ms_p99 gauge",
    `tchat_chat_list_duration_ms_p99 ${snap.chatList.p99Ms}`,
    "# HELP tchat_chat_requests_total Total chat completion requests by status.",
    "# TYPE tchat_chat_requests_total counter",
    `tchat_chat_requests_total{status="ok"} ${snap.chatRequests.ok}`,
    `tchat_chat_requests_total{status="error"} ${snap.chatRequests.error}`,
    "# HELP process_resident_memory_bytes Resident memory size in bytes.",
    "# TYPE process_resident_memory_bytes gauge",
    `process_resident_memory_bytes ${snap.memoryBytes.rss}`,
    "# HELP process_heap_used_bytes V8 heap used in bytes.",
    "# TYPE process_heap_used_bytes gauge",
    `process_heap_used_bytes ${snap.memoryBytes.heapUsed}`,
    "",
  ];
  return lines.join("\n");
}

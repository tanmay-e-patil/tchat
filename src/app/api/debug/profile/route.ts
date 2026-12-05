import v8 from "node:v8";
import { NextResponse } from "next/server";
import { isDevProfilerEnabled } from "@/lib/env-guards";

export const dynamic = "force-dynamic";
export const revalidate = 0;

async function measureEventLoopLagMs(): Promise<number> {
  const start = performance.now();
  await new Promise((resolve) => setTimeout(resolve, 10));
  return Number(Math.max(0, performance.now() - start - 10).toFixed(3));
}

export async function GET() {
  if (!isDevProfilerEnabled()) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const eventLoopLagMs = await measureEventLoopLagMs();

  return NextResponse.json(
    {
      runtime: process.versions.bun ? `bun-${process.versions.bun}` : `node-${process.versions.node}`,
      pid: process.pid,
      uptimeSeconds: Number(process.uptime().toFixed(2)),
      eventLoopLagMs,
      memoryUsage: process.memoryUsage(),
      cpuUsage: process.cpuUsage(),
      heapStatistics: v8.getHeapStatistics(),
      timestamp: new Date().toISOString(),
    },
    {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    }
  );
}

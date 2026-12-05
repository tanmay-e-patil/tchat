import { NextResponse } from "next/server";
import {
  getMetricsSnapshot,
  renderPrometheusMetrics,
} from "@/lib/observability/metrics";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(req: Request) {
  const format = new URL(req.url).searchParams.get("format");
  if (format === "json") {
    return NextResponse.json(getMetricsSnapshot(), {
      headers: { "Cache-Control": "no-store" },
    });
  }

  return new NextResponse(renderPrometheusMetrics(), {
    status: 200,
    headers: {
      "Content-Type": "text/plain; version=0.0.4; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

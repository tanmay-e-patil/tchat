export const LIMIT_CODES = ["USAGE_LIMIT_EXCEEDED", "RATE_LIMITED"] as const;
export type LimitCode = (typeof LIMIT_CODES)[number];

export type LimitErrorBody = {
  code: LimitCode;
  message: string;
  limit: number;
  retryAfter: number;
  resetAt: string;
};

export type UsageSnapshot = {
  used: number;
  limit: number;
  remaining: number;
  periodStart: string;
  resetAt: string;
  now: string;
};

function isLimitCode(value: unknown): value is LimitCode {
  return LIMIT_CODES.some((code) => code === value);
}

// ai@5's chat transport throws `new Error(await response.text())`, so the 429 body arrives as error.message.
export function parseLimitError(text: string): LimitErrorBody | null {
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof body !== "object" || body === null) return null;
  const { code, message, limit, retryAfter, resetAt } = body as Record<
    string,
    unknown
  >;
  if (
    !isLimitCode(code) ||
    typeof message !== "string" ||
    typeof limit !== "number" ||
    typeof retryAfter !== "number" ||
    typeof resetAt !== "string"
  ) {
    return null;
  }
  return { code, message, limit, retryAfter, resetAt };
}

export function limitMessage(body: LimitErrorBody): string {
  switch (body.code) {
    case "USAGE_LIMIT_EXCEEDED": {
      const time = new Date(body.resetAt).toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit",
      });
      return `Free plan limit of ${body.limit} reached. Resets at ${time}.`;
    }
    case "RATE_LIMITED":
      return `Too many requests. Try again in ${body.retryAfter}s.`;
  }
}

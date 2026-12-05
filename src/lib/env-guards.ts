type EnvLike = Record<string, string | undefined>;

/**
 * True when running in a production deployment.
 * Local `next start` sets NODE_ENV=production, so local preview/test explicitly
 * sets APP_ENV=development or APP_ENV=test; Vercel or APP_ENV=production is always production.
 */
export function isProductionRuntime(env: EnvLike = process.env): boolean {
  if (env.VERCEL === "1" || env.VERCEL === "true") return true;
  if (env.APP_ENV === "production") return true;
  if (env.NODE_ENV === "production") {
    return env.APP_ENV !== "development" && env.APP_ENV !== "test";
  }
  return false;
}

/** Dev-only email/password login for local previews and E2E. Hard-disabled in production. */
export function isDevAuthEnabled(env: EnvLike = process.env): boolean {
  return env.TCHAT_DEV_AUTH === "1" && !isProductionRuntime(env);
}

/** Dev-only runtime profiler endpoint. Hard-disabled in production. */
export function isDevProfilerEnabled(env: EnvLike = process.env): boolean {
  return env.TCHAT_DEV_PROFILER === "1" && !isProductionRuntime(env);
}

/** Dev-only deterministic AI mock for offline previews and E2E. Hard-disabled in production. */
export function isMockAIEnabled(env: EnvLike = process.env): boolean {
  return env.TCHAT_MOCK_AI === "1" && !isProductionRuntime(env);
}

/**
 * Selects node-postgres for local/standard Postgres URLs and neon-http for Neon URLs.
 * Can be explicitly overridden with DB_DRIVER=pg or DB_DRIVER=neon-http.
 */
export function shouldUseNodePostgres(
  databaseUrl: string | undefined,
  env: EnvLike = process.env
): boolean {
  if (env.DB_DRIVER === "pg") return true;
  if (env.DB_DRIVER === "neon-http") return false;
  if (!databaseUrl) return false;

  try {
    const parsed = new URL(databaseUrl);
    const host = parsed.hostname.toLowerCase();
    if (host.endsWith(".neon.tech") || host === "neon.tech") {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

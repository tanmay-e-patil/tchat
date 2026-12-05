import { describe, expect, test } from "bun:test";
import {
  isDevAuthEnabled,
  isDevProfilerEnabled,
  isMockAIEnabled,
  isProductionRuntime,
  shouldUseNodePostgres,
} from "./env-guards";

describe("env-guards", () => {
  test("treats NODE_ENV=production without explicit dev APP_ENV as production", () => {
    expect(isProductionRuntime({ NODE_ENV: "production" })).toBe(true);
    expect(
      isDevProfilerEnabled({ NODE_ENV: "production", TCHAT_DEV_PROFILER: "1" })
    ).toBe(false);
    expect(
      isDevAuthEnabled({ NODE_ENV: "production", TCHAT_DEV_AUTH: "1" })
    ).toBe(false);
    expect(
      isMockAIEnabled({ NODE_ENV: "production", TCHAT_MOCK_AI: "1" })
    ).toBe(false);
  });

  test("hard-disables dev flags on Vercel even if APP_ENV=development", () => {
    const vercelEnv = {
      VERCEL: "1",
      APP_ENV: "development",
      NODE_ENV: "development",
      TCHAT_DEV_PROFILER: "1",
      TCHAT_DEV_AUTH: "1",
      TCHAT_MOCK_AI: "1",
    };
    expect(isProductionRuntime(vercelEnv)).toBe(true);
    expect(isDevProfilerEnabled(vercelEnv)).toBe(false);
    expect(isDevAuthEnabled(vercelEnv)).toBe(false);
    expect(isMockAIEnabled(vercelEnv)).toBe(false);
  });

  test("hard-disables dev flags when APP_ENV=production", () => {
    const prodEnv = {
      APP_ENV: "production",
      NODE_ENV: "development",
      TCHAT_DEV_PROFILER: "1",
      TCHAT_DEV_AUTH: "1",
      TCHAT_MOCK_AI: "1",
    };
    expect(isProductionRuntime(prodEnv)).toBe(true);
    expect(isDevProfilerEnabled(prodEnv)).toBe(false);
    expect(isDevAuthEnabled(prodEnv)).toBe(false);
    expect(isMockAIEnabled(prodEnv)).toBe(false);
  });

  test("allows dev flags in local preview/test when explicitly opted in", () => {
    const previewEnv = {
      NODE_ENV: "production",
      APP_ENV: "development",
      TCHAT_DEV_PROFILER: "1",
      TCHAT_DEV_AUTH: "1",
      TCHAT_MOCK_AI: "1",
    };
    expect(isProductionRuntime(previewEnv)).toBe(false);
    expect(isDevProfilerEnabled(previewEnv)).toBe(true);
    expect(isDevAuthEnabled(previewEnv)).toBe(true);
    expect(isMockAIEnabled(previewEnv)).toBe(true);
  });

  test("requires explicit opt-in flags even in development", () => {
    const devEnv = { NODE_ENV: "development", APP_ENV: "development" };
    expect(isDevProfilerEnabled(devEnv)).toBe(false);
    expect(isDevAuthEnabled(devEnv)).toBe(false);
    expect(isMockAIEnabled(devEnv)).toBe(false);
  });

  test("selects node-postgres for localhost and neon-http for neon.tech", () => {
    expect(
      shouldUseNodePostgres("postgresql://tchat:tchat@127.0.0.1:54332/tchat", {})
    ).toBe(true);
    expect(
      shouldUseNodePostgres(
        "postgresql://user:pass@ep-cool-123.us-east-2.aws.neon.tech/neondb?sslmode=require",
        {}
      )
    ).toBe(false);
    expect(
      shouldUseNodePostgres("postgresql://user:pass@ep-cool.neon.tech/db", {
        DB_DRIVER: "pg",
      })
    ).toBe(true);
    expect(
      shouldUseNodePostgres("postgresql://tchat:tchat@127.0.0.1:54332/tchat", {
        DB_DRIVER: "neon-http",
      })
    ).toBe(false);
  });
});

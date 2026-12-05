import { defineConfig, devices } from "@playwright/test";

const port = Number(process.env.PLAYWRIGHT_PORT ?? 3100);
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? `http://127.0.0.1:${port}`;
const databaseUrl =
  process.env.DATABASE_URL ??
  "postgresql://tchat:tchat@127.0.0.1:54332/tchat";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 30_000,
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]],
  use: {
    baseURL,
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: process.env.PLAYWRIGHT_BASE_URL
    ? undefined
    : {
        command: `bun run start -- -H 127.0.0.1 -p ${port}`,
        url: `${baseURL}/healthz`,
        reuseExistingServer: !process.env.CI,
        timeout: 60_000,
        env: {
          ...process.env,
          APP_ENV: "test",
          DATABASE_URL: databaseUrl,
          DB_DRIVER: "pg",
          TCHAT_DEV_AUTH: "1",
          TCHAT_MOCK_AI: "1",
          TCHAT_DEV_PROFILER: "1",
          BETTER_AUTH_SECRET:
            process.env.BETTER_AUTH_SECRET ??
            "tchat-local-dev-secret-0123456789abcdef",
          BETTER_AUTH_URL: baseURL,
          NEXT_PUBLIC_APP_URL: baseURL,
          BETTER_AUTH_TRUSTED_ORIGINS: baseURL,
        },
      },
});

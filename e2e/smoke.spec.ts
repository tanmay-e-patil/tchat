import { expect, test, type Page } from "@playwright/test";

const DEV_EMAIL = "dev@tchat.local";
const DEV_PASSWORD = "dev-password-1234";

async function signInAsDev(page: Page) {
  await page.goto("/auth/login");
  await expect(
    page.getByRole("form", { name: /local development sign in/i })
  ).toBeVisible();

  await page.getByLabel("Email").fill(DEV_EMAIL);
  await page.getByLabel("Password").fill(DEV_PASSWORD);

  const [authRes] = await Promise.all([
    page.waitForResponse(
      (res) =>
        res.url().includes("/api/auth/sign-in/email") &&
        res.request().method() === "POST"
    ),
    page.getByRole("button", { name: /sign in with dev account/i }).click(),
  ]);
  expect(authRes.status()).toBe(200);
  await page.waitForURL((url) => url.pathname === "/");
}

test("1. healthz, dev login, and sidebar search/filter", async ({
  page,
  request,
}) => {
  const health = await request.get("/healthz");
  expect(health.status()).toBe(200);
  const healthJson = (await health.json()) as { ok: boolean; db: string };
  expect(healthJson).toMatchObject({ ok: true, db: "ok" });

  await signInAsDev(page);

  await expect(
    page.getByRole("link", { name: "Streaming markdown & KaTeX architecture" })
  ).toBeVisible();

  const searchBox = page.getByRole("searchbox").or(page.getByPlaceholder(/search/i));
  await searchBox.first().fill("100%_");

  await expect(
    page.getByRole("link", { name: "100%_coverage & wildcard search check" })
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Historical archive thread" })
  ).toHaveCount(0);
});

test("2. open seeded thread and render markdown + code content", async ({
  page,
}) => {
  await signInAsDev(page);

  await page
    .getByRole("link", { name: "Streaming markdown & KaTeX architecture" })
    .click();

  await expect(page).toHaveURL(/\/chat\/11111111-2222-4333-0001-000000000001/);
  await expect(
    page.getByText(/splits incoming markdown into stable blocks/i)
  ).toBeVisible();
});

test("3. create and submit a new chat prompt", async ({ page }) => {
  await signInAsDev(page);

  const promptInput = page.getByRole("textbox").last();
  await promptInput.fill("Hello from Playwright smoke test");

  const [chatRes] = await Promise.all([
    page.waitForResponse(
      (res) =>
        res.url().endsWith("/api/chat") && res.request().method() === "POST"
    ),
    promptInput.press("Enter"),
  ]);

  expect(chatRes.status()).toBe(200);
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}/);
  await expect(
    page.getByText(/deterministic local preview response/i)
  ).toBeVisible();
  // Wait for streaming to finish so server-side onFinish persists before cleanup
  await expect(page.getByRole("button", { name: "Copy" })).toBeVisible();

  // Clean up the synthetic smoke-test thread so repeated runs stay tidy
  const createdChatId = new URL(page.url()).pathname.split("/").pop();
  if (createdChatId) {
    const del = await page.request.delete("/api/chat", {
      data: { chatId: createdChatId },
    });
    expect(del.status()).toBe(200);
  }
});

test("4. mobile viewport (390x844) has no horizontal overflow", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signInAsDev(page);

  const checkNoOverflow = async () => {
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflow).toBeLessThanOrEqual(1);
  };

  await checkNoOverflow();

  await page.goto("/settings/account");
  await expect(page.getByText("Privacy Mode")).toBeVisible();
  await checkNoOverflow();
});

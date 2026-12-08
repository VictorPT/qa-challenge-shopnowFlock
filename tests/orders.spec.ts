import { test, expect } from "@playwright/test";
import { login, resetData } from "./helpers";

test.beforeEach(async ({ request }) => {
  await resetData(request);
});

// Seed order #2 was created at 2026-10-15T02:30:00Z, which is 10/14/2026 23:30 in Argentina (UTC-3).
test("[BUG-11] the order list shows the date in Argentina time", async ({ page }) => {
  await login(page);
  await page.getByTestId("nav-orders").click();
  await expect(page.getByTestId("order-row-2")).toContainText("10/14/2026");
});

test("[BUG-11] the order detail shows date and time in Argentina time", async ({ page }) => {
  await login(page);
  await page.getByTestId("nav-orders").click();
  await page.getByTestId("order-link-2").click();
  await expect(page.getByTestId("order-date")).toHaveText("Date: 10/14/2026 · 23:30");
});

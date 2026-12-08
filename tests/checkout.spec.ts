import { test, expect } from "@playwright/test";
import { addFromDetail, login, payCheckout, resetData } from "./helpers";

test.beforeEach(async ({ request }) => {
  await resetData(request);
});

test("[BUG-01] a slow but approved payment shows the order confirmation, not an error", async ({ page }) => {
  const before = await (await page.request.get("/api/payments")).status(); // 401: not logged in yet
  expect(before).toBe(401);

  await login(page);
  const seedPayments = (await (await page.request.get("/api/payments")).json()).length;

  // The ergonomic chair costs $129: totals over $100 make the simulated processor take ~4 s.
  await addFromDetail(page, 8, 1);
  await page.goto("/checkout");
  await payCheckout(page);

  await expect(page.getByTestId("order-success")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("checkout-error")).toHaveCount(0);

  const payments = await (await page.request.get("/api/payments")).json();
  expect(payments).toHaveLength(seedPayments + 1);
});

test("[BUG-01] the user is never told the payment failed while being charged for it", async ({ page }) => {
  await login(page);
  const seedPayments = (await (await page.request.get("/api/payments")).json()).length;

  await addFromDetail(page, 8, 1);
  await page.goto("/checkout");
  await payCheckout(page);

  // Wait for whatever outcome the UI shows, then give the server time to finish processing.
  await expect(page.getByTestId("order-success").or(page.getByTestId("checkout-error"))).toBeVisible({ timeout: 15_000 });
  const failed = await page.getByTestId("checkout-error").isVisible();
  await page.waitForTimeout(5_000);

  const payments = await (await page.request.get("/api/payments")).json();
  expect(payments).toHaveLength(failed ? seedPayments : seedPayments + 1);
});

test("[BUG-12] checkout accepts names and addresses with accents and ñ", async ({ page }) => {
  await login(page);
  await addFromDetail(page, 1, 1);
  await page.goto("/checkout");
  await payCheckout(page, { name: "José Muñoz", address: "Av. Córdoba 1234" });

  await expect(page.getByTestId("order-success")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId("order-shipping")).toContainText("José Muñoz, Av. Córdoba 1234");
});

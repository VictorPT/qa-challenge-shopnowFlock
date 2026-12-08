import { test, expect } from "@playwright/test";
import { addFromDetail, apiLogin, checkoutBody, resetData } from "./helpers";

test.beforeEach(async ({ request }) => {
  await resetData(request);
});

// The original version of this test only checked that the total was visible, so it could never fail
// on a wrong amount. It now asserts the actual values.
test("the cart total is calculated correctly", async ({ page }) => {
  await addFromDetail(page, 1, 2);
  await page.goto("/cart");
  await expect(page.getByTestId("cart-line-1")).toBeVisible();
  await expect(page.getByTestId("cart-line-total-1")).toHaveText("$16.70");
  await expect(page.getByTestId("cart-subtotal")).toHaveText("$16.70");
  await expect(page.getByTestId("cart-total")).toHaveText("$16.70");
});

test("[BUG-07] a product added from the catalog is still in the cart after reloading", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("quick-add-1").click();
  await expect(page.getByTestId("catalog-message")).toBeVisible();
  await expect(page.getByTestId("nav-cart")).toHaveText("Cart (1)");

  await page.reload();
  await expect(page.getByTestId("nav-cart")).toHaveText("Cart (1)");
  await page.getByTestId("nav-cart").click();
  await expect(page.getByTestId("cart-line-1")).toBeVisible();
});

test("[BUG-09] adding from the detail page twice cannot exceed the available stock", async ({ page }) => {
  // Bluetooth headphones: stock 3.
  await addFromDetail(page, 2, 3);
  await page.getByTestId("add-to-cart").click();
  await page.getByTestId("nav-cart").click();
  await expect(page.getByTestId("cart-qty-2")).toHaveValue("3");
});

test("[BUG-09] the catalog Add button cannot exceed the available stock", async ({ page }) => {
  await page.goto("/");
  for (let i = 0; i < 5; i++) await page.getByTestId("quick-add-2").click();
  await page.getByTestId("nav-cart").click();
  await expect(page.getByTestId("cart-qty-2")).toHaveValue("3");
});

test("[BUG-10] line totals are rounded to the cent, not truncated", async ({ page }) => {
  // 3 × $8.35 = $25.05 (today it shows $25.04).
  await addFromDetail(page, 1, 3);
  await page.goto("/cart");
  await expect(page.getByTestId("cart-line-total-1")).toHaveText("$25.05");
  await expect(page.getByTestId("cart-total")).toHaveText("$25.05");
});

test("[BUG-10] the amount charged uses correctly rounded line totals", async ({ request }) => {
  await apiLogin(request);
  // 3 × $8.35 = $25.05 and 3 × $39.90 = $119.70.
  const res = await request.post("/api/checkout", {
    data: checkoutBody([{ productId: 1, quantity: 3 }, { productId: 4, quantity: 3 }]),
  });
  expect(res.status()).toBe(201);
  const order = await res.json();
  expect(order.subtotal).toBe(144.75);
  expect(order.total).toBe(144.75);
});

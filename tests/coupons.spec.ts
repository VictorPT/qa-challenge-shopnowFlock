import { test, expect } from "@playwright/test";
import { addFromDetail, apiLogin, checkoutBody, resetData } from "./helpers";

test.beforeEach(async ({ request }) => {
  await resetData(request);
});

test("[BUG-06] a lowercase coupon code gives the same discount in the cart", async ({ page }) => {
  await addFromDetail(page, 1, 10); // 10 × $8.35 = $83.50
  await page.goto("/cart");
  await page.getByTestId("coupon-input").fill("flock10");
  await page.getByTestId("coupon-apply").click();

  await expect(page.getByTestId("coupon-applied")).toContainText("10%");
  await expect(page.getByTestId("cart-discount")).toHaveText("-$8.35");
  await expect(page.getByTestId("cart-total")).toHaveText("$75.15");
});

test("[BUG-06] the API treats coupon codes as case-insensitive", async ({ request }) => {
  const validate = await request.post("/api/coupons/validate", { data: { code: "flock10" } });
  expect(validate.status()).toBe(200);
  expect((await validate.json()).percent).toBe(10);

  await apiLogin(request);
  const res = await request.post("/api/checkout", { data: checkoutBody([{ productId: 1, quantity: 10 }], ["flock10"]) });
  expect(res.status()).toBe(201);
  const order = await res.json();
  expect(order.discount).toBe(8.35);
  expect(order.total).toBe(75.15);
});

test("[BUG-08] a second coupon cannot be added after reloading the cart", async ({ page }) => {
  await addFromDetail(page, 1, 10);
  await page.goto("/cart");
  await page.getByTestId("coupon-input").fill("FLOCK10");
  await page.getByTestId("coupon-apply").click();
  await expect(page.getByTestId("coupon-applied")).toHaveCount(1);

  await page.reload();
  await page.getByTestId("coupon-input").fill("BIENVENIDA15");
  await page.getByTestId("coupon-apply").click();

  await expect(page.getByTestId("coupon-error")).toBeVisible();
  await expect(page.getByTestId("coupon-applied")).toHaveCount(1);
  await expect(page.getByTestId("cart-total")).toHaveText("$75.15");
});

test("[BUG-13] after emptying the cart, a coupon can be applied to a new cart", async ({ page }) => {
  await addFromDetail(page, 1, 1);
  await page.goto("/cart");
  await page.getByTestId("coupon-input").fill("FLOCK10");
  await page.getByTestId("coupon-apply").click();
  await expect(page.getByTestId("coupon-applied")).toHaveCount(1);

  // Empty the cart (coupons are dropped with it) and start again without reloading the page.
  await page.getByTestId("cart-remove-1").click();
  await expect(page.getByTestId("cart-empty")).toBeVisible();
  await page.getByTestId("nav-products").click();
  await page.getByTestId("product-link-1").click();
  await page.getByTestId("add-to-cart").click();
  await page.getByTestId("nav-cart").click();

  await page.getByTestId("coupon-input").fill("FLOCK10");
  await page.getByTestId("coupon-apply").click();
  await expect(page.getByTestId("coupon-error")).toHaveCount(0);
  await expect(page.getByTestId("coupon-applied")).toHaveCount(1);
});

import { expect, type APIRequestContext, type Page } from "@playwright/test";

export const USERS = {
  ana: { email: "ana@shopnow.test", password: "Ana12345" },
  bruno: { email: "bruno@shopnow.test", password: "Bruno12345" },
};

export const VALID_CARD = "4242424242424242";
export const SHIPPING = { name: "Ana Garcia", address: "1234 Corrientes Ave" };

/** Resets the app data to a fresh install (products, stock, sample orders and payments). */
export async function resetData(request: APIRequestContext) {
  const res = await request.post("/api/test/reset");
  expect(res.ok()).toBeTruthy();
}

export async function login(page: Page, user: { email: string; password: string } = USERS.ana) {
  await page.goto("/login");
  await page.getByTestId("login-email").fill(user.email);
  await page.getByTestId("login-password").fill(user.password);
  await page.getByTestId("login-submit").click();
  await expect(page.getByTestId("logout")).toBeVisible();
}

/** Logs in through the API. The `request` context keeps the `sid` cookie for later calls. */
export async function apiLogin(request: APIRequestContext, user: { email: string; password: string } = USERS.ana) {
  const res = await request.post("/api/login", { data: user });
  expect(res.status()).toBe(200);
}

/** Opens a product detail page and adds `quantity` units to the cart. */
export async function addFromDetail(page: Page, productId: number, quantity: number) {
  await page.goto(`/product/${productId}`);
  await page.getByTestId("quantity-select").selectOption(String(quantity));
  await page.getByTestId("add-to-cart").click();
  await expect(page.getByTestId("detail-message")).toBeVisible();
}

/** Fills the checkout form (the page must already be on /checkout) and clicks Pay. */
export async function payCheckout(
  page: Page,
  { name = SHIPPING.name, address = SHIPPING.address, card = VALID_CARD } = {},
) {
  await page.getByTestId("shipping-name").fill(name);
  await page.getByTestId("shipping-address").fill(address);
  await page.getByTestId("card-number").fill(card);
  await page.getByTestId("pay-button").click();
}

/** Body for POST /api/checkout with valid shipping and card. */
export function checkoutBody(items: { productId: number; quantity: number }[], coupons: string[] = []) {
  return { items, coupons, shipping: SHIPPING, card: { number: VALID_CARD } };
}

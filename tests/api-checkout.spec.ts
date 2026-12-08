import { test, expect } from "@playwright/test";
import { apiLogin, checkoutBody, resetData, USERS } from "./helpers";

test.beforeEach(async ({ request }) => {
  await resetData(request);
});

async function stockOf(request: import("@playwright/test").APIRequestContext, id: number) {
  return (await (await request.get(`/api/products/${id}`)).json()).stock as number;
}

test("[BUG-02] a user cannot read another user's order", async ({ request }) => {
  // Order #3 belongs to Bruno (seed data). Ana must not see his name, address or items.
  await apiLogin(request, USERS.ana);
  const res = await request.get("/api/orders/3");
  expect([403, 404]).toContain(res.status());
  expect(await res.text()).not.toContain("Bruno");
});

for (const quantity of [-3, 0, 0.5]) {
  test(`[BUG-03] checkout rejects an invalid quantity (${quantity}) and does not touch stock`, async ({ request }) => {
    await apiLogin(request);
    const res = await request.post("/api/checkout", { data: checkoutBody([{ productId: 1, quantity }]) });
    expect(res.status()).toBe(400);
    expect(await stockOf(request, 1)).toBe(25);
  });
}

test("[BUG-04] checkout rejects a quantity above the available stock with 409", async ({ request }) => {
  await apiLogin(request);
  // Ergonomic chair: stock 2.
  const res = await request.post("/api/checkout", { data: checkoutBody([{ productId: 8, quantity: 5 }]) });
  expect(res.status()).toBe(409);
  expect(await stockOf(request, 8)).toBe(2);
});

test("[BUG-04] stock already sold cannot be sold again", async ({ request }) => {
  await apiLogin(request);
  const first = await request.post("/api/checkout", { data: checkoutBody([{ productId: 8, quantity: 2 }]) });
  expect(first.status()).toBe(201);
  const second = await request.post("/api/checkout", { data: checkoutBody([{ productId: 8, quantity: 1 }]) });
  expect(second.status()).toBe(409);
  expect(await stockOf(request, 8)).toBe(0);
});

test("[BUG-05] checkout rejects more than one coupon per purchase", async ({ request }) => {
  await apiLogin(request);
  const res = await request.post("/api/checkout", {
    data: checkoutBody([{ productId: 1, quantity: 10 }], ["FLOCK10", "BIENVENIDA15"]),
  });
  expect(res.status()).toBe(400);
  expect((await (await request.get("/api/payments")).json())).toHaveLength(2);
});

test("[BUG-05] sending the same coupon twice does not double the discount", async ({ request }) => {
  await apiLogin(request);
  const res = await request.post("/api/checkout", {
    data: checkoutBody([{ productId: 1, quantity: 10 }], ["FLOCK10", "FLOCK10"]),
  });
  // Either rejected, or applied once: 10% of $83.50 = $8.35.
  if (res.status() === 201) {
    const order = await res.json();
    expect(order.discount).toBe(8.35);
    expect(order.total).toBe(75.15);
  } else {
    expect(res.status()).toBe(400);
  }
});

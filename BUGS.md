# Bugs found

Sorted by priority (most important first). All bugs were reproduced on a fresh install (`npm run reset`) with the test users. Every bug has at least one automated test that fails today. Run `npm test`, or `npx playwright test -g "BUG-04"` for a single bug.

| ID | Title | Source | Severity | Priority |
|---|---|---|---|---|
| BUG-01 | Slow payments show "failed" but the customer is charged | Report 1 | Critical | P1 |
| BUG-02 | Any logged-in user can read other users' orders | Found by me | Critical | P1 |
| BUG-03 | Checkout accepts negative, zero and fractional quantities | Found by me | Critical | P1 |
| BUG-04 | Checkout never checks stock: products are oversold | Found by me | High | P1 |
| BUG-05 | The API accepts several coupons (or the same one twice) | Found by me | High | P1 |
| BUG-06 | Lowercase coupon codes are accepted with a 0% discount | Report 2 | High | P1 |
| BUG-07 | Products added from the catalog disappear on reload | Report 3 | High | P2 |
| BUG-08 | After a reload, a second coupon can be added in the cart | Found by me | High | P2 |
| BUG-09 | The cart can hold more units than the available stock | Found by me | Medium | P2 |
| BUG-10 | Line totals are truncated: some amounts are 1 cent off | Found by me | Medium | P2 |
| BUG-11 | Late-evening orders show the next day's date | Found by me | Medium | P2 |
| BUG-12 | Names/addresses with accents or ñ are rejected | Found by me (assumption) | Medium | P2 |
| BUG-13 | After emptying the cart, no coupon can be applied | Found by me | Low | P3 |

**Fixes (optional extension):** every bug has a minimal fix in `app/`, one commit per bug with the ID in the message (`git log --oneline`). BUG-08 and BUG-13 share one root cause, so they share one commit. With all the fixes applied, the full suite passes (24/24).

**Note on the tests the team left:** `tests/cart.spec.ts` "the cart total is calculated correctly" only checked that the total was *visible*, so it could never catch a wrong amount. I rewrote it to assert the values. `tests/login.spec.ts` is fine as a smoke test.

---

## BUG-01 — Slow payments show "failed" but the customer is charged

- **Source:** user report 1 ("Sometimes when I pay it says it failed, but I still got charged.")
- **Type:** Integration
- **Severity:** Critical
- **Priority:** P1. Customers are charged without a confirmation, and the cart is not emptied, so the natural reaction ("Please try again") charges them **a second time**. This means money taken without an order confirmation, plus chargebacks and support tickets.
- **Preconditions:** logged in as Ana. Cart total **over $100** (for example 1 × Ergonomic chair, $129).
- **Steps to reproduce:**
  1. Add 1 × Ergonomic chair (`/product/8`) to the cart.
  2. Go to checkout and fill in name `Ana Garcia`, address `1234 Corrientes Ave`, card `4242424242424242`.
  3. Click **Pay**.
  4. After ~3 s, the page shows "We couldn't process your payment. Please try again."
  5. Open **My payments** / **My orders**.
- **Expected result:** the order confirmation page ("Thanks for your purchase!") is shown. The user is never told the payment failed if it was approved.
- **Actual result:** an error message is shown, the cart is kept, but the order (#4) and an approved $129.00 payment exist. Clicking Pay again creates a second order and a second charge.
- **Evidence:** `evidence/BUG-01-checkout-error.png`, `evidence/BUG-01-payment-charged.png`
- **Automated test:** `tests/checkout.spec.ts` (two `[BUG-01]` tests)
- **Root cause in the code:** the client aborts the request after `PAYMENT_TIMEOUT_MS = 3000` (`app/web/src/pages/Checkout.tsx:8`) and turns the abort into a generic "couldn't process" error (`Checkout.tsx:45`). The server waits 4 s for totals > $100 (`app/server/api.ts:185`) and keeps going after the client gives up: it records the payment and the order. There is also no idempotency key, so a retry is a brand-new charge.

## BUG-02 — Any logged-in user can read other users' orders

- **Source:** found by me
- **Type:** Security
- **Severity:** Critical
- **Priority:** P1. Broken access control (IDOR) exposes another customer's personal data: full name, shipping address, items and amounts. Order IDs are sequential, so all orders can be listed by counting up.
- **Preconditions:** logged in as Ana (user 1). Order #3 belongs to Bruno (seed data).
- **Steps to reproduce:**
  1. Log in as Ana.
  2. Open `http://localhost:4321/orders/3`, or call `GET /api/orders/3`.
- **Expected result:** `404` (or `403`). The UI shows "Order not found."
- **Actual result:** `200` with Bruno's order: `"shipping": {"name": "Bruno Diaz", "address": "742 Evergreen St, Rosario"}`, items and totals. The UI renders it.
- **Evidence:** `evidence/BUG-02-ana-sees-bruno-order.png`
- **Automated test:** `tests/api-checkout.spec.ts` → `[BUG-02] a user cannot read another user's order`
- **Root cause in the code:** `app/server/api.ts:123` looks the order up by ID only. Unlike `GET /orders` (`api.ts:117`), it doesn't filter by `userId`.

## BUG-03 — Checkout accepts negative, zero and fractional quantities

- **Source:** found by me (API)
- **Type:** Logic / Security
- **Severity:** Critical
- **Priority:** P1. A negative quantity creates an order with a **negative total** (an "approved payment" of -$25.05) and **adds** stock. Zero and fractional quantities create real orders and leave stock as a decimal. Anyone with a session can do this with one request.
- **Preconditions:** logged in (any user).
- **Steps to reproduce:**
  1. `POST /api/checkout` with `{"items":[{"productId":1,"quantity":-3}], "shipping":{"name":"Ana Garcia","address":"1234 Corrientes Ave"}, "card":{"number":"4242424242424242"}}`.
  2. Repeat with `"quantity": 0` and `"quantity": 0.5`.
  3. `GET /api/products/1` and `GET /api/payments`.
- **Expected result:** `400 invalid data` for each request. Stock and payments are unchanged.
- **Actual result:** `201` every time. Order totals are `-25.05`, `0` and `4.17`, each with an "approved" payment. The mug's stock goes 25 → 28 → 28 → 27.5.
- **Evidence:** request/response above, reproduced with the API test.
- **Automated test:** `tests/api-checkout.spec.ts` → `[BUG-03] checkout rejects an invalid quantity (-3 | 0 | 0.5)…`
- **Root cause in the code:** `app/server/api.ts:168`. `Number(item.quantity)` is used without checking it's an integer ≥ 1. The UI limits quantities, but the API trusts the client.

## BUG-04 — Checkout never checks stock: products are oversold

- **Source:** found by me (API, also reachable from the UI through BUG-09)
- **Type:** Logic / Data
- **Severity:** High
- **Priority:** P1. The spec says "Users can't buy more than the available stock", and the API documents `409 out of stock`, but `409` is never returned. Customers pay for products we don't have, and stock goes negative.
- **Preconditions:** logged in. Ergonomic chair (`id 8`) has stock 2.
- **Steps to reproduce:**
  1. `POST /api/checkout` with `{"items":[{"productId":8,"quantity":5}], …valid shipping and card…}`.
  2. `GET /api/products/8`.
- **Expected result:** `409`, no order, and stock stays at 2.
- **Actual result:** `201`, an order for $645.00 is charged, and the chair's stock becomes **-3**. The same happens when you buy the last 2 units and then 1 more.
- **Evidence:** reproduced with the API test (stock -3 after the request).
- **Automated test:** `tests/api-checkout.spec.ts` → two `[BUG-04]` tests
- **Root cause in the code:** `app/server/api.ts:160-170` and `208-211`. There is no comparison of the requested quantity against `product.stock`, and the stock is decremented without a floor. Repeated `productId`s in `items` are not added up either, and the stock is re-read after the 4 s wait (`api.ts:192`), so two concurrent checkouts can both pass.

## BUG-05 — The API accepts several coupons (or the same one twice)

- **Source:** found by me (API)
- **Type:** Logic / Security
- **Severity:** High
- **Priority:** P1. This is direct revenue loss. The "only one coupon per purchase" rule exists only in the UI: a request with `FLOCK10` + `BIENVENIDA15` gets 25% off, and `FLOCK10` twice gets 20% off.
- **Preconditions:** logged in.
- **Steps to reproduce:**
  1. `POST /api/checkout` with 10 × Ceramic mug (subtotal $83.50) and `"coupons": ["FLOCK10", "BIENVENIDA15"]`.
  2. Repeat with `"coupons": ["FLOCK10", "FLOCK10"]`.
- **Expected result:** `400` for two different coupons. A repeated code is rejected, or applied once (discount $8.35).
- **Actual result:** `201` with a discount of $20.88 (25%), and `201` with a discount of $16.70 (20%).
- **Evidence:** reproduced with the API tests.
- **Automated test:** `tests/api-checkout.spec.ts` → two `[BUG-05]` tests
- **Root cause in the code:** `app/server/api.ts:172-181` loops over every code in `coupons` and applies them all. `cartTotals` (`app/shared/money.ts:19`) adds up all the discounts.

## BUG-06 — Lowercase coupon codes are accepted with a 0% discount

- **Source:** user report 2 ("The discount code is accepted but the price doesn't change.")
- **Type:** Logic
- **Severity:** High
- **Priority:** P1. This is a customer-facing promotion failure. The spec explicitly says `FLOCK10` and `flock10` are the same coupon. Users get a success message ("Coupon flock10 applied (0%)") and pay full price.
- **Preconditions:** any product in the cart (for example 10 × Ceramic mug = $83.50).
- **Steps to reproduce:**
  1. In the cart, type `flock10` in the discount code box and click **Apply**.
- **Expected result:** "Coupon FLOCK10 applied (10%)". Discount -$8.35, total $75.15.
- **Actual result:** "Coupon flock10 applied (0%)". Discount -$0.00, total $83.50. `POST /api/coupons/validate {"code":"flock10"}` returns `{"code":"flock10","percent":0}`, and the order is charged without a discount.
- **Evidence:** `evidence/BUG-06-lowercase-coupon-0pct.png`
- **Automated test:** `tests/coupons.spec.ts` → two `[BUG-06]` tests (UI and API)
- **Root cause in the code:** `app/server/api.ts:20`. The lookup (`find`) is case-insensitive, but the percent is read with the *typed* code, `COUPONS[typed] ?? 0`, instead of the matched `key`.

## BUG-07 — Products added from the catalog disappear on reload

- **Source:** user report 3 ("Some things disappear from my cart when I reload the page.")
- **Type:** Logic
- **Severity:** High
- **Priority:** P2. The spec says the cart persists after closing the browser. Lost carts mean lost sales. It's only "some things" because products added from the detail page *do* persist.
- **Preconditions:** empty cart.
- **Steps to reproduce:**
  1. On the catalog (`/`), click **Add** on Ceramic mug. The header shows "Cart (1)".
  2. Reload the page (or close and reopen the browser).
- **Expected result:** the header still shows "Cart (1)" and the mug is in the cart.
- **Actual result:** "Cart (0)" and the cart is empty. Products added from the detail page in the same session do survive.
- **Evidence:** reproduced with the UI test.
- **Automated test:** `tests/cart.spec.ts` → `[BUG-07] a product added from the catalog is still in the cart after reloading`
- **Root cause in the code:** `app/web/src/pages/Catalog.tsx:24` calls `cart.setItems(...)` directly, which updates React state but skips `persist()` / `localStorage` (`app/web/src/cart.tsx:54-58`). The detail page uses `cart.add()`, which does persist.

## BUG-08 — After a reload, a second coupon can be added in the cart

- **Source:** found by me
- **Type:** Logic
- **Severity:** High
- **Priority:** P2. Same revenue loss as BUG-05, but reachable by any customer through the normal UI. It's P2 only because BUG-05 (the server-side fix) also closes it at payment time.
- **Preconditions:** 10 × Ceramic mug in the cart.
- **Steps to reproduce:**
  1. Apply `FLOCK10`.
  2. Reload the page.
  3. Apply `BIENVENIDA15`.
- **Expected result:** "Only one coupon can be used per purchase." Total stays at $75.15.
- **Actual result:** both coupons are listed. Discount -$20.88 (25%), total $62.62, and the order is charged with both discounts. The screenshot shows the same issue combined with BUG-06: `flock10` (0%) + `BIENVENIDA15`.
- **Evidence:** `evidence/BUG-08-two-coupons.png`
- **Automated test:** `tests/coupons.spec.ts` → `[BUG-08] a second coupon cannot be added after reloading the cart`
- **Root cause in the code:** `app/web/src/cart.tsx:52` and `79`. The "coupon already applied" flag is a `useRef(false)` kept in memory. It is not derived from `coupons`, which *is* persisted, so it resets to `false` on every reload.

## BUG-09 — The cart can hold more units than the available stock

- **Source:** found by me
- **Type:** Logic / UI
- **Severity:** Medium
- **Priority:** P2. The spec says users can't buy more than the stock. Combined with BUG-04, the oversold order goes through and is charged.
- **Preconditions:** empty cart. Bluetooth headphones (`id 2`) have stock 3.
- **Steps to reproduce:**
  1. On `/product/2`, choose quantity 3 and click **Add to cart**.
  2. Click **Add to cart** again.
  3. Open the cart. Alternatively, click **Add** on the headphones 5 times in the catalog.
- **Expected result:** the second add is refused with a message, or capped. The cart shows at most 3.
- **Actual result:** the cart shows 6 (or 5 from the catalog), and checkout accepts it.
- **Evidence:** reproduced with the UI tests.
- **Automated test:** `tests/cart.spec.ts` → two `[BUG-09]` tests
- **Root cause in the code:** `app/web/src/cart.tsx:24-30` (`mergeItem`) and `60-66` (`add`). The new quantity is added to the existing one without a check against `product.stock`. The catalog quick-add (`Catalog.tsx:23-24`) has no check either. Only the cart quantity box caps (`cart.tsx:70`).

## BUG-10 — Line totals are truncated: some amounts are 1 cent off

- **Source:** found by me
- **Type:** Logic
- **Severity:** Medium
- **Priority:** P2. Wrong money amounts in the cart, the order and the charge. The amount is small but systematic, and it affects accounting and reconciliation.
- **Preconditions:** empty cart.
- **Steps to reproduce:**
  1. Add 3 × Ceramic mug ($8.35) from `/product/1`.
  2. Open the cart.
- **Expected result:** line total and total $25.05 (3 × 8.35).
- **Actual result:** **$25.04**. Other affected cases: 6 × mug ($50.09 instead of $50.10), 9 × mug, and 3 or 6 × Urban backpack ($119.69 instead of $119.70). The server charges the same wrong amount.
- **Evidence:** `evidence/BUG-10-rounding.png`
- **Automated test:** `tests/cart.spec.ts` → two `[BUG-10]` tests (UI and API)
- **Root cause in the code:** `app/shared/money.ts:7`. `Math.floor(price * quantity * 100) / 100` truncates a floating-point product (8.35 × 3 × 100 = 2504.9999…) instead of rounding it. This file is shared by the client and the server.

## BUG-11 — Late-evening orders show the next day's date

- **Source:** found by me
- **Type:** Logic / UI
- **Severity:** Medium
- **Priority:** P2. Orders placed between 21:00 and 23:59 Argentina time show the wrong date (the UTC date) next to the correct local time. This causes confusion and support tickets ("I ordered on the 14th").
- **Preconditions:** logged in as Ana. Seed order #2 was created at `2026-10-15T02:30:00Z`, which is 10/14/2026 23:30 in Argentina (UTC-3).
- **Steps to reproduce:**
  1. Open **My orders**, then open order #2.
- **Expected result:** date `10/14/2026`, time `23:30`.
- **Actual result:** `10/15/2026 · 23:30`. The time is local but the date is UTC.
- **Evidence:** `evidence/BUG-11-order-date.png`
- **Automated test:** `tests/orders.spec.ts` → two `[BUG-11]` tests
- **Root cause in the code:** `app/server/api.ts:26`. The date is taken from `iso.slice(0, 10)` (UTC), while the time on line 25 uses `Intl.DateTimeFormat` with `America/Argentina/Buenos_Aires`.

## BUG-12 — Names/addresses with accents or ñ are rejected

- **Source:** found by me. The spec doesn't define the allowed characters, so this is an assumption: *I assume Spanish names must be accepted for an Argentine audience. If the PO confirms it, this is a bug.*
- **Type:** Logic / UI
- **Severity:** Medium
- **Priority:** P2. Customers named García, Muñoz, Peña and others can't finish a purchase. The error message ("Please fill in the shipping details") is misleading because the fields *are* filled in.
- **Preconditions:** logged in, any product in the cart.
- **Steps to reproduce:**
  1. At checkout, enter name `José Muñoz`, address `Av. Córdoba 1234`, card `4242424242424242`.
  2. Click **Pay**.
- **Expected result:** the order is created.
- **Actual result:** `400` "Please fill in the shipping details."
- **Evidence:** reproduced with the UI test.
- **Automated test:** `tests/checkout.spec.ts` → `[BUG-12] checkout accepts names and addresses with accents and ñ`
- **Root cause in the code:** `app/server/api.ts:149`. `SAFE_TEXT = /^[A-Za-z0-9 .,#/-]+$/` only allows ASCII, and it reuses the "empty fields" message (`api.ts:151`).

## BUG-13 — After emptying the cart, no coupon can be applied

- **Source:** found by me
- **Type:** Logic
- **Severity:** Low
- **Priority:** P3. The user is blocked from using a valid coupon in the same session until they reload. The workaround is a reload.
- **Preconditions:** a product in the cart.
- **Steps to reproduce:**
  1. Apply `FLOCK10`.
  2. Remove the product, so the cart is empty and the coupon is dropped with it.
  3. Without reloading, add a product again and open the cart.
  4. Apply `FLOCK10`.
- **Expected result:** the coupon is applied.
- **Actual result:** "Only one coupon can be used per purchase.", although no coupon is applied.
- **Evidence:** reproduced with the UI test.
- **Automated test:** `tests/coupons.spec.ts` → `[BUG-13] after emptying the cart, a coupon can be applied to a new cart`
- **Root cause in the code:** same in-memory flag as BUG-08. `remove()` (`app/web/src/cart.tsx:73-76`) clears the coupons when the cart becomes empty, but doesn't reset `couponAppliedRef`.

---

### Observations raised as questions, not bugs (see `ANALYSIS.md`)

- The cart (including the applied coupon) is not tied to the user: after Ana logs out, Bruno sees her cart on the same browser.
- The detail page offers at most 10 units, even for products with 25-40 in stock.
- Declined payments don't appear in "My payments".
- The confirmation email can't be verified in this environment.
- The logout cookie is cleared without `HttpOnly`/`SameSite` (no practical impact, noted for the security review).

# Spec analysis

## Questions for the PO (prioritized)

1. **What should happen when the payment processor is slow or the connection drops?** The API doc says the processor "may take a few seconds", but the spec does not say how long the customer waits, what they are told if the wait runs out, or whether a retry can charge them twice. (This is user report 1: see BUG-01.) Do we need an idempotency key, or a "pending" state for payments?
2. **Who can see an order?** I assume an order is visible only to the user who placed it. The spec says "a logged-in user can see *their* orders", but it does not say what happens when someone opens another user's order ID. (See BUG-02.)
3. **Is stock reserved, and when?** Is stock checked when the user adds to the cart, when they open checkout, or only when they pay? Should the cart tell the user when a product's stock drops below what is in their cart? What happens when two customers buy the last unit at the same time?
4. **Coupon rules beyond "one per purchase":**
   - What percentages exist, and do coupons expire?
   - Can a coupon be used once per user, or any number of times?
   - Is the discount calculated before or after shipping and taxes? (The spec doesn't mention either: do they exist?)
   - How is the discount rounded: to the cent, half-up?
   - If the coupon becomes invalid between the cart and payment, what does the user see?
5. **Rounding of money:** are line totals and the discount rounded to the cent (half-up), or truncated? Is the charged amount always exactly the amount the user saw? (See BUG-10.)
6. **Confirmation email:** what does it contain, who sends it, and should it be sent when the order is created or when the payment is confirmed? It can't be verified in this environment (no mail service or outbox).
7. **Cart persistence and users:** should the cart belong to the browser or to the account? If Ana logs out and Bruno logs in on the same browser, should Bruno see Ana's cart and coupon (that's what happens today)? Should the cart follow the user to another device? How long does it last?
8. **Quantity limits:** is there a maximum per order besides stock? (Today the detail page offers at most 10 units, even when there are 40 in stock.) What should happen when the user types a number above stock in the cart: cap it silently or show a message?
9. **Shipping data validation:** which characters are allowed in the name and address? Spanish names (García, Muñoz, Córdoba, "3° B") must work for an Argentine audience. (See BUG-12.) Is a phone number, zip code or province required?
10. **Card validation:** is "16 digits" the full rule (Luhn check? expiry date and CVV? Amex has 15 digits)? Should declined payments show up in "My payments"?
11. **Dates and times:** "shown in Argentina time": in which format (MM/DD/YYYY or DD/MM/YYYY, which is the norm in Argentina)? 24-hour clock? Should "My payments" show a date (today it doesn't)?
12. **Search:** case-insensitive? Does it also match on description or category? Partial words? Should category matching ignore case?
13. **Currency:** the spec says "dollars". US dollars, for a site that shows Argentina time? Should there be thousands separators? (Today they are shown: $1,234.00.)

## Ambiguities found

- **"Users can't buy more than the available stock"** is stated only for the detail page. It is not clear whether it applies across several "add" actions, to the catalog quick-add, to the cart quantity box and to the API.
- **"Only one per purchase"** coupon: it is not said whether this is enforced on the client, on the server or both. A purchase with two coupons should be impossible, not just hidden by the UI.
- **"The cart persists even if the user closes the browser"**: for how long, on which device, and is the applied coupon part of what persists?
- **"Minimum 1"** in the cart: what happens if the user deletes the number or types 0 (remove the line, reset to 1, or show an error)?
- **"Totals are shown in dollars with two decimals"**: the rounding rule for intermediate values isn't defined.
- **"The payment is processed and the order is created"**: no order of operations or behavior on partial failure (payment approved but order not saved, or the other way round).
- **"Log in before paying"**: the spec doesn't say whether the user goes back to checkout after login, or whether the cart is kept. (Today it redirects back to checkout and keeps the cart.)
- **"They can also see their payments"**: which payments (approved only? declined? refunds?) and which fields?
- **"Dates and times"**: the order list shows only the date and the detail shows date and time. It isn't specified what each screen should show.
- **The discount** is "a percentage of the subtotal". Does that hold if a later rule adds shipping costs?

## Assumptions I make to move forward

- An order and its payment are private to the user who placed them. Other users get `404` (or `403`).
- Stock is validated **on the server at payment time**, which returns `409` as documented, and also in the UI when adding to the cart. The total in the cart can never exceed the stock.
- Quantities are **whole numbers ≥ 1**. Anything else is invalid data → `400`.
- The one-coupon rule is enforced by the server too: a checkout with more than one coupon (including the same one twice) is rejected with `400`.
- Coupon codes are case-insensitive and ignore surrounding spaces, and they show and are stored in their canonical form (`FLOCK10`).
- Money is rounded **half-up to the cent** at each line, at the discount and at the total. The amount charged equals the amount shown in the cart and at checkout.
- A valid card with a slow processor response must end in the confirmation page. The user must never see "payment failed" when they were actually charged.
- "Argentina time" means `America/Argentina/Buenos_Aires` (UTC-3, no DST) for **both** the date and the time. I keep the current MM/DD/YYYY format, because the spec does not define one.
- Spanish characters (accents, ñ, °) are valid in name and address.
- The cart belongs to the browser (localStorage), as it is implemented today. I raise the logout behavior as a question, not as a bug.
- The confirmation email cannot be verified locally. I treat it as out of scope, but it's on the list of questions.
- Declined payments not appearing in "My payments" is acceptable until the PO says otherwise.

# AI usage

## Tools and models

- **Claude Code** (Anthropic, model Claude Opus 5.5), running as an agent inside VS Code with access to the repo, a shell and Playwright.
- Playwright (already in the repo) was used both for the deliverable tests and, through the agent, to capture the screenshots in `evidence/`.

## What I delegated to AI

- **Reading and cross-referencing:** README, SPEC, USER_REPORTS, API doc, seed data and the whole `app/` code. The agent mapped each spec rule to the code that implements it (or doesn't).
- **First draft of hypotheses:** a list of suspected bugs from the code review, *before* touching the app. For example, the 3 s client timeout vs. the 4 s processor delay, the coupon percent read with the typed code, and the catalog using `setItems` instead of `add`.
- **Reproduction against the running app:** an ad-hoc Node script that hit the documented API (coupons, IDOR, quantities, stock, multiple coupons, accents, declined card, rounding) and printed status codes and bodies.
- **A brute-force search for rounding errors:** every product × quantities 1-10, comparing `Math.floor` with `Math.round`. It found the exact failing combinations (3 × $8.35 → $25.04, 3 × $39.90 → $119.69).
- **Drafting** `ANALYSIS.md`, `BUGS.md` and the Playwright specs, plus the optional fixes in `app/` (one commit per bug).

## What I verified and how

- **Every bug was reproduced, not just inferred from the code.** The agent's code-reading hypotheses were only written up after the API script or a browser test showed the wrong behavior. Status codes, totals and stock values in `BUGS.md` come from real responses.
- **The tests fail for the right reason.** I ran the suite on the original app and read the failure message of each test, not just the red count. For example, BUG-10 fails with `Expected "$25.05" / Received "$25.04"`, BUG-06 with `Received "Coupon flock10 applied (0%)"`, and BUG-02 with status `200` instead of `403/404`. A test that fails because of a wrong locator or a timeout in setup would not count.
- **The tests pass once the bugs are fixed.** I applied a minimal fix per bug in `app/` and ran the whole suite against the fixed app: 24/24 green. This is how I made sure the tests aren't tied to the buggy behavior and will work as regression tests.
- **Screenshots were checked by eye** (for example BUG-01: the error message shown while My payments has a new $129 charge).
- **Type check (`tsc --noEmit`)** after the fixes. It caught a type error the agent introduced (see below).
- **The test rules from the README:** bug ID in the name, `resetData` in `beforeEach`, `data-testid` locators only, no `test.fail/skip/only`, no reading of `app/` from tests, and no change to `playwright.config.ts` or the dependencies.

## What I discarded or corrected from the output, and why

- **The first API probe used `curl` with shell variables, and its quoting broke** (empty responses). It looked as if coupons didn't validate at all. I discarded those results and redid the probe with a small Node `fetch` script.
- **The BUG-04 fix introduced a TypeScript error** (`lines` implicitly `any[]` once it was captured in a closure). `tsc` caught it, and I fixed it inside the same BUG-04 commit so each bug stays in one commit.
- **An "actual result" in the first BUGS.md draft for BUG-08** used numbers from the screenshot, which mixed in the lowercase coupon (BUG-06). I corrected it to the numbers of the plain scenario and explained the screenshot separately.
- **The first idea for the BUG-13 test reloaded the page between steps.** A reload *hides* that bug (it resets the in-memory flag), so the test navigates inside the SPA instead.
- **For BUG-05 with the same coupon twice, the spec doesn't say whether to reject it or apply it once.** I didn't hard-code one fix: the test accepts either `400` or a single 10% discount.
- **The agent tried to restart the developer's running dev server** so the fixed server code would load. That was blocked. Instead the fixes were verified on a second instance (port 4322) with a temporary config, which was deleted afterwards. The committed `playwright.config.ts` is unchanged.
- **Kept out of BUGS.md on purpose** and raised as PO questions instead: the cart being shared between users on the same browser, the 10-unit limit on the detail page, and declined payments not being listed. The spec doesn't say these are wrong.

## Evidence

- `evidence/*.png`: screenshots captured by the agent with Playwright during the session.
- The commit history shows the workflow: one commit with analysis, reports and tests, then one commit per fixed bug (`git log --oneline`).

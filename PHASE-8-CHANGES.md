# Phase 8: what changed, where, and how it was checked

Date: 11 Dec 2026. Nothing is committed yet.

**Safety net:** a full backup of the real database was taken before any change:
`backups/finarc-before-phase8-20261211-0258.dump` (restore with `pg_restore`). `backups/` is git-ignored.
**No database schema changes.** The one new piece of stored data lives in an app setting (see 1.3).

---

## 1. Fixes (data that was quietly off)

### 1.1 Net-worth history was approximate
- **Problem:** past points valued investments as if you had always held today's holdings, so January included
  funds bought in July. The year view's January showed ₹10.3L of investments where ₹40K was right.
- **Fix:** each past point now counts only the units you held on that date. If a recorded portfolio snapshot exists
  near that date (within 7 days, or the same month for the year view), it uses the recorded value. Each point is tagged
  `live`, `snapshot` or `estimate`. The Net worth card shows a footnote when some past values are estimates.
- **Also fixed:** the year view of cash balances took each month's balance on the 1st, not at month end.
- **Where:** `src/lib/finance/history.ts` (new), `src/lib/finance/history-reports.ts` (new),
  `src/app/api/reports/networth-history/route.ts`, `src/app/api/reports/account-history/route.ts`,
  `src/components/reports/wealth-cards.tsx`, `src/components/reports/report-data.ts`.

### 1.2 Custom ranges compared against the wrong period
- **Problem:** with a custom range (e.g. 1–15 Nov), "against previous period" ignored it and compared this month
  with last month.
- **Fix:** the comparison now uses your range and the same number of days just before it, labelled
  "Nov 1 – Nov 15" vs "The 15 days before". The cards check that the comparison matches the range on screen.
- **Where:** `src/app/api/reports/comparison/route.ts`, `src/app/(app)/reports/page.tsx`,
  `src/components/reports/overview-cards.tsx`, `src/components/reports/spending-cards.tsx`.

### 1.3 "Uncategorised" spending (most of it was money lent)
- **Problem:** lending or borrowing created ordinary expense/income transactions, so a ₹3,445 loan to a friend counted
  as spending. That's why this month showed ₹4,185 instead of ₹740.
- **Fix:** transactions created by Dues (lent, borrowed, received back, paid back) are now linked to their due. Every
  total treats them as money moved, not income or spending: dashboard, reports, cash flow, budgets, account insights,
  the AI chat summary and the Telegram summary. On the account page they appear as "Dues in" and "Dues out".
- **Default category, as you asked (no "Uncategorised" bucket):** an expense saved without a category goes to your
  existing catch-all ("Miscellaneous"). This applies to the app, recurring rules and the Telegram bot. No category is
  ever created automatically.
- **Your data:** the existing ₹3,445 "Lent to ff" transaction was linked to its due. Two old uncategorised expenses
  (₹40 on Kotak Infinity, ₹222.20 on Axis Platinum) were set to Miscellaneous.
- **Where:** `src/lib/finance/due-links.ts` (new; links stored in the `dueTransactionLinks` app setting),
  `src/lib/finance/default-category.ts` (new), `src/lib/finance/analytics.ts`, `src/lib/finance/budgets.ts`,
  `src/lib/finance/ledger-effect.ts`, `src/lib/services/{accounts,transactions,recurring}.ts`,
  `src/app/api/dues/route.ts`, `src/app/api/dues/[id]/route.ts`, `src/app/api/transactions/route.ts`,
  `src/app/api/reports/{cashflow,summary}/route.ts`, `src/components/transactions/transactions-overview.tsx`,
  `src/components/accounts/{account-detail.tsx,use-account-ledger.ts}`, `src/hooks/use-data.ts`.
- The "No category" tile and its striped legend were removed from Spending by category.

### 1.4 History endpoints slowing down over time
- **Problem:** every point replayed every transaction since the start.
- **Fix:** one pass over transactions builds all points. First load went from ~280 ms to ~19 ms on your data.
  Old and new outputs were compared point by point: identical except where 1.1 fixed them.

### 1.5 Found during testing
- **"$" after unlocking on a new device:** on a browser that had never opened Finarc, amounts showed in $ after the
  first unlock until a reload, because the currency request made while locked was refused and never retried. Now
  everything is re-fetched once you unlock. File: `src/components/auth/pin-gate.tsx`.
- **"Run due now" flashed ₹0:** it cleared every cached number in the app before refreshing, so cards fell back to
  loading and the counters re-counted from ₹0. It now refreshes in place.
  File: `src/app/(app)/recurring/page.tsx`.
- **Telegram `/add 300 from <account>`:** with no category word, the account was ignored and the entry went to the
  default account. Fixed in `src/lib/telegram/add-command.ts`.
- **This-month totals in the Telegram and AI summaries** started from the 1st at the current time of day, so they
  missed earlier hours. They now use the same month range as the dashboard.
- **Card statement cycle on the account page:** now treats the statement day as the last day of the cycle,
  matching the bank and the new Statements card.

---

## 2. New features

### 2.1 Credit cards: statement cycles and utilisation trend
On a credit card's page, below the period tiles:
- **Statements card:** this cycle's spend so far, days left and due date; an alert when a statement is due, part paid
  or missed. Lists past statements with what was spent, the statement balance and a status (Paid / Due in N days /
  Part paid / Missed), with a "Show all 12" toggle. If statement or due days aren't set, it offers "Edit card".
- **Utilisation trend:** daily share of your limit for the last 180 days, with a 30% guide line (shaded above it),
  statement-day markers, and average / peak / days over 30%. Works with the keyboard and screen readers.
- **Where:** `src/lib/finance/card-cycles.ts`, `src/app/api/credit-cards/[id]/cycles/route.ts`,
  `src/components/accounts/card-cycles.tsx`, `src/components/charts/threshold-area.tsx` (new chart),
  `src/app/(app)/accounts/[id]/page.tsx`. Shared helpers exported from `src/lib/finance/credit-cards.ts`.

### 2.2 Bills calendar
On the Recurring page: a month view of recurring payments, card bills, statement dates and dues.
- Totals for Going out, Still to pay and Coming in. A day's agenda appears when you select it, plus "Later this
  month".
- Statuses: done, scheduled, due, overdue, part paid. Card bills show "Auto-pay on" when a card-payment rule exists.
- Keyboard: arrow keys move by day or week, across months; Home/End jump within the week.
- **Where:** `src/lib/finance/bills-calendar.ts`, `src/app/api/bills/calendar/route.ts`,
  `src/components/recurring/bills-calendar.tsx`, `src/app/(app)/recurring/page.tsx`.
  `src/app/(app)/transactions/page.tsx` now opens the Dues tab from `?tab=dues` (the calendar links there).

### 2.3 Telegram `/add`
`/add 450 food`, `/add 450 food lunch with team`, `/add 1,200 fuel from hdfc`, `/add 2.5k shopping yesterday`,
`/add income 5000 freelance into hdfc`, `/add +5000 freelance`.
- Understands ₹ / rs, commas, k and L; "yesterday"; an account after from / via / using (or in / into / to for income).
- Matches categories and accounts by name, and asks rather than guessing when a name is ambiguous. Unknown categories
  go to Miscellaneous. With no account named, it uses your default account.
- Replies "Added expense ₹450.00 · Food · HDFC · 11 Dec". `/help` lists the examples. `/ask` and `/insight` are unchanged.
- **Where:** `src/lib/telegram/add-command.ts` (new), `src/app/api/telegram/webhook/route.ts`.

### 2.4 Tests
- `npm test`: 63 unit tests (Node's built-in runner, no new packages) covering:
  - **Balances:** every transaction type, and 1,600 random transactions checked against a full replay. The
    browser's ledger is checked against the server's.
  - **Income and spending rules and savings rate:** refunds, investments, dues and transfers excluded; exact decimals.
  - **Cash-flow buckets:** income, spending, debt, investments and kept add up; the hub balances.
  - **Card statements and utilisation; history holdings and snapshots; custom ranges; bills totals; `/add` parsing.**
  - The cash-flow maths moved into `src/lib/finance/cashflow.ts` (unchanged logic) and the income/spending rule into
    `flowOf` / `summariseFlows` in `analytics.ts`, so the app and the tests share one copy.
- `npm run test:seed-smoke`: fills a `*_smoke` database with fake data. It refuses any other database.
- `npm run test:pages`: opens all 13 pages at phone (375×812) and desktop (1440×900) in headless Chrome, Brave, Edge
  or Chromium. It fails on crashes, console errors, failed API calls, sideways overflow or error screens, and saves
  screenshots to `.smoke-shots/` (git-ignored). Set `SMOKE_THEME=light` for light mode. Example:
  `SMOKE_URL=http://localhost:3100 SMOKE_PIN=135790 npm run test:pages`
- Files: `tests/unit/*.test.ts`, `tests/smoke/seed.ts`, `tests/smoke/pages.ts`; scripts added to `package.json`.

---

## 3. How it was verified
- **Fake data on a separate database** (`finarc_smoke`, never the real one) with a second app server:
  - 12 months of salary, rent, card spends, a half-paid September bill, a refund, a loan EMI, mutual fund SIPs and a
    stock, recurring rules, budgets.
  - Dues created through the app's API; Telegram `/add` sent through the bot handler.
- **Every figure was checked against a separate hand calculation** (Python, sharing no code with the app): all five
  balances, net worth ₹3,23,413, December income ₹85,000 and spending ₹26,870 (lent and borrowed money excluded),
  savings rate 68.39%, November comparison, cash flow, card statements, utilisation and calendar totals.
- **Pages:** 26/26 checks in dark and 26/26 in light (13 pages × phone and desktop).
- **By eye in light mode:** Reports (Overview, Spending, Cash flow, Wealth) and the toasts. The toast is
  intentionally a dark pill, like the header; it clears the phone's bottom navigation.
- **Calendar:** clicking and arrow keys checked in the browser.
- **Code checks:** TypeScript clean, ESLint clean on all changed files (one old `<img>` warning in the PIN screen),
  production `next build` succeeds, and no traces of the reference project's name.
- **Exported fake data:** `smoke-test-data/` (JSON backup and CSV, made by the same code as Settings → Export). Read its
  README first. **Never import it into the real app:** import replaces all data and settings, including the PIN.
- The smoke database was dropped afterwards; your real database was confirmed untouched.

---

## 4. Suggestions for next
1. **Month-to-date comparisons:** on the 11th, "this month vs last month" compares 11 days with 30. Compare with the
   1st–11th of last month instead (or offer both).
2. **`/undo` for the bot:** delete the last `/add` within a few minutes, for typos.
3. **Write-off for dues:** mark a due as written off (or forgiven), recorded as a loss or gift.
4. **Snapshots in the backup:** Export JSON doesn't include portfolio snapshots, so restoring a backup loses the
   recorded history the net-worth chart now uses.
5. **Safer import:** keep the current PIN and Telegram settings when importing, or ask first. Today a backup from
   another copy silently replaces them.
6. **Price history per holding:** store daily prices so past investment values are exact, not estimates.
7. **Tax summary custom range:** it ignores custom from/to dates today.
8. **Cache clearing elsewhere:** nine other places (after edits and deletes) also clear cached data before
   refreshing, as "Run due now" did. Harmless, but they flash loading states; worth the same fix in one pass.
9. **History API trimming:** the history endpoints still return future days (to month or year end) and next January;
   the charts already hide them, so it only costs a little speed.
10. **Run tests in CI:** add `npm test` to deploys, and `test:pages` against a seeded smoke database.

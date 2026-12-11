# Smoke-test data (fake)

Fake data used to smoke-test Phase 8, exported the same way **Settings → Data → Export JSON / Export CSV** does.
Every account is named "Smoke …". None of it is real.

| File | What it is |
| --- | --- |
| `finarc-backup-2026-12-11.json` | Full Finarc backup (same format as Export JSON) |
| `finarc-transactions-2026-12-11.csv` | All 154 transactions (same format as Export CSV) |

## ⚠️ Do not import this into your real app

**Settings → Import** deletes all current data **and all settings** before loading the file. Importing this backup into
your real Finarc would:

- erase your real accounts, transactions, holdings, dues, budgets and rules;
- set the app PIN to the smoke-test PIN (`135790`);
- remove your Telegram bot link and other saved settings.

Only import it into a separate test copy that runs on its own database (for example `finarc_smoke`).

## What's in it

- **Accounts:** Smoke Savings (₹1.5L opening), Smoke Cash, Smoke Card (₹1L limit, statement on the 10th, due on the
  25th), Smoke Card Lite (₹40K limit, no billing days), Smoke Home Loan (₹5L).
- **Jan 1 – Dec 11, 2026:** monthly salary ₹85K, rent, electricity, ATM withdrawals, groceries, restaurant, shopping and
  streaming on the card, loan EMI, card bill paid in full every month **except September (half paid)**, a ₹1,200
  card refund in June, and freelance income in March and August.
- **Investments:** Smoke Index Fund (lump sum in March, SIPs June–December) and 10 Smoke Co shares.
- **Dues** (created through the app's API): lent ₹5,000 to Smoke Friend (₹2,000 back), lent ₹1,500 to Smoke Neighbour
  (overdue), borrowed ₹8,000 from Smoke Cousin.
- **Telegram `/add`** entries sent through the bot handler (e.g. "/add 450 food lunch with team",
  "/add 300 from smoke card").
- **Recurring rules:** gym, streaming, rent, salary and card autopay. **Budgets:** Food ₹6K and Shopping ₹8K a month.

Not included: portfolio snapshots (the app's export doesn't include them).

## Figures it was checked against (Dec 2026, before the `/add` entries)

Worked out by hand separately from the app's code; the app matched every one:

| Figure | Expected | App |
| --- | --- | --- |
| Net worth | ₹3,23,413 | ₹3,23,413 |
| December income / spending | ₹85,000 / ₹26,870 | same |
| Savings rate | 68.39% | 68.39% |
| Savings / Cash / Card / Card Lite / Loan | 5,45,400 / 35,850 / 10,737 / 7,300 / 3,20,000 | same |
| Card statements | Sep part-paid (₹3,414 left), Oct–Nov paid, Dec ₹10,737 due Dec 25 | same |

To rebuild the same database from scratch: `npm run test:seed-smoke` against an empty `*_smoke` database (see
`tests/smoke/seed.ts`).

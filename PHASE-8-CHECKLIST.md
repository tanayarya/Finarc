# Phase 8 checklist

Tick each one off as you look at it in the app. (Full details: `PHASE-8-CHANGES.md`.)

## Fixes: check your numbers
- [ ] **Reports → Wealth → Net worth (Year):** early months no longer include investments you bought later.
  A small note appears when some past values are estimates.
- [ ] **Reports → Custom range:** "Against last period" compares with the same number of days just before your range.
- [ ] **Dashboard → this month's spending:** money lent through Dues is no longer counted as spending
  (yours went from ₹4,185 to ₹740).
- [ ] **New expense with no category:** it lands in **Miscellaneous**. No "Uncategorised" anywhere.
- [ ] **Account page (bank):** lending and repayments show as **Dues in / Dues out**.
- [ ] **Charts load faster** (history charts are about 10× quicker).

## Fixes found while testing
- [ ] After unlocking on a new phone or browser, amounts show **₹**, not $.
- [ ] **Recurring → Run due now:** numbers no longer flash to ₹0.
- [ ] **Telegram summaries** now cover the whole month from the 1st.

## New features: try them
- [ ] **A credit card's page → Statements:** each month's bill marked Paid / Due / Part paid / Missed.
- [ ] **A credit card's page → Utilisation trend:** daily % of your limit, with a 30% guide line.
- [ ] **Recurring → Bills calendar:** a month view of bills, card dues and dues. Click a day, or use the arrow keys.
- [ ] **Telegram:** send `/add 450 food` or `/add 1200 fuel from hdfc`. The bot replies with what it saved.

## Tests (for later use)
- [ ] `npm test`: 63 checks on the money calculations. All pass.
- [ ] `npm run test:pages`: opens every page on phone and desktop sizes. 52/52 pass (dark and light).

## Changes to your real data (backup in `backups/`)
- [ ] The ₹3,445 "Lent to ff" transaction is linked to its due.
- [ ] Two old expenses (₹40 and ₹222.20) were moved to Miscellaneous.

## Test data
- [ ] `smoke-test-data/` holds the fake data I tested with (JSON and CSV).
  ⚠️ **Never import it into the real app**: import wipes your data and sets the PIN to the test PIN.

## Ideas for next (pick any)
- [ ] Compare the 1st–11th of this month with the 1st–11th of last month
- [ ] `/undo` in the bot
- [ ] Write off a due someone won't pay
- [ ] Include portfolio snapshots in the backup
- [ ] Keep your PIN and Telegram settings when importing

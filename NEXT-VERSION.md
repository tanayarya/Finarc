# Finarc: next version plan

Based on a year of sample data (522 transactions, 22 holdings, ₹1.1 crore portfolio).

**Size:** S = small, M = medium, L = large.

## 1. Do first: make the numbers more useful

| # | What | Why | Size |
|---|------|-----|------|
| 1 | **Yearly return (XIRR)** per holding and overall | "+12.87%" doesn't say over how long. XIRR accounts for when each amount went in, so SIPs, FDs and stocks can be compared fairly. | M |
| 2 | **Longer cash forecast** | "Balance ahead" on the dashboard covers 3 months. Stretch it to 6 or 12, and count deposits that mature in that time. | S |
| 3 | **US stocks in dollars and rupees** | Split the gain into "share price" and "exchange rate". | M |
| 4 | **Trading charges in the balance check** | The form checks units x price; charges are checked only on saving. Show the total with charges before saving. | S |

## 2. Graphs (done)

| Graph | Question it answers | Where |
|-------|---------------------|-------|
| Balance ahead: cash as a water level, with everyday spending as a shaded part | Will I run short, and when? | Dashboard |
| Against the index: a bubble per holding, ahead of or behind the line | Am I beating a simple index fund? | Investments |
| Target mix: a fader per asset class, dragged to where you want it | Which part has drifted? | Investments |
| Money coming back: each deposit and bond as an arc landing on its date | When does money come back, and how much? | Investments |
| Why it changed: net worth split into saved, investments and loans | Why did my net worth change? | Reports, Wealth |
| Growing habits: one line over the year against your usual range, coloured where it runs above, with every habit ranked beside it | Which habit is growing? | Reports, Spending |
| Pay it off sooner: a tile per payment left, and a slider for extra | When am I debt free, and how much interest do I save? | Loan account |

The index follows the app currency (Nifty 50 for INR, S&P 500 for USD, FTSE 100 for GBP and so on). Currencies without one don't show that card.

Left out on purpose: interest and dividend income by month. The payouts are few and uneven, so the chart would be mostly empty. The total is one line inside "Why it changed".

## 3. Missing features

| # | What | Size |
|---|------|------|
| 1 | **Goals** (house, emergency fund, travel): target, date, monthly amount needed | M |
| 2 | **Import bank statements** (CSV first, then PDF) with duplicate detection | L |
| 3 | **Tax view**: short and long term capital gains, 80C used, TDS, by financial year | L |
| 4 | **Match balance**: "my bank says ₹X", and Finarc adds one correcting entry. More important now that spending above the balance is blocked | S |
| 5 | **FD and RD maturity**: reminder, then one tap to redeem or renew | S |
| 6 | **Insurance**: policies, cover, renewal dates, linked to Vault files | M |
| 7 | **Split a transaction** across categories | M |

## 4. Safety

| # | What | Why | Size |
|---|------|-----|------|
| 1 | **Backups that aren't limited by size** | Vercel limits a single response to about 4.5 MB, so a JSON backup with many Vault files can fail. Send files in parts. | M |
| 2 | **Automatic weekly backup** with a "last backup" date | A backup you must remember isn't one. | M |
| 3 | **Re-lock old Vault files** with the new secret | Files added before `FINARC_DOCUMENT_SECRET` was set still depend on the old database URL. | S |

## Suggested order

1. **Version 1.2:** match balance, maturity reminders, charges in the check, re-lock Vault files
2. **Version 1.3:** XIRR, longer cash forecast, bigger backups
3. **Version 1.4:** goals, statement import
4. **Version 2.0:** tax view, insurance

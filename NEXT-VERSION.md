# Finarc: next version plan

Based on a year of sample data (522 transactions, 22 holdings, ₹1.1 crore portfolio).

**Size:** S = small, M = medium, L = large.

## 1. Do first: make the numbers more useful

| # | What | Why | Size |
|---|------|-----|------|
| 1 | **Real cash runway** | Today it counts only scheduled payments (rent, EMIs, SIPs, card bills). Groceries, fuel and shopping are left out, so it looks better than it is. Show both: "bills only" and "with usual spending". | S |
| 2 | **Yearly return (XIRR)** per holding and overall | "+12.87%" doesn't say over how long. XIRR accounts for when each amount went in, so SIPs, FDs and stocks can be compared fairly. | M |
| 3 | **6 to 12 month cash forecast** | One line of future bank balance with salary, bills, SIPs, FD maturities and card dues, and a warning on the day it gets low. | M |
| 4 | **US stocks in dollars and rupees** | Split the gain into "share price" and "exchange rate". | M |
| 5 | **Trading charges in the balance check** | The form checks units x price; charges are checked only on saving. Show the total with charges before saving. | S |

## 2. Graphs to add

| Graph | Question it answers | Where |
|-------|---------------------|-------|
| Balance forecast line | Will I run short, and when? | Dashboard |
| Portfolio against Nifty 50 | Am I beating a simple index fund? | Investments |
| Net worth split: saved / market / loan paid | Why did my net worth change? | Reports, Wealth |
| Maturity timeline (FD, RD, bonds) | When does money come back, and how much? | Investments |
| Target mix against actual mix | What should I buy next to stay balanced? | Investments |
| Loan payoff curve, with "pay ₹5,000 extra" | When am I debt free, and how much interest do I save? | Loan account |
| Monthly spending by category, 12 months | Which habit is growing? | Reports, Spending |
| Interest and dividend income by month | What does my money earn? | Investments |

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

1. **Version 1.2:** real cash runway, match balance, maturity reminders, charges in the check, re-lock Vault files
2. **Version 1.3:** XIRR, Nifty 50 comparison, cash forecast, maturity timeline, bigger backups
3. **Version 1.4:** goals, target mix, loan payoff, statement import
4. **Version 2.0:** tax view, insurance

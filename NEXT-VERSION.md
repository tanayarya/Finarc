# Finarc: next version plan

Updated 3 January 2027. For review: **nothing here has been started.** It replaces the plan of 28 December and keeps what is still open from it.

**Size:** S = a day or less, M = a few days, L = a week or more, for one developer.

---

## 1. Where it stands

Most of what the last plan called the biggest opportunity is done:

- **The assistant** knows the real figures, follows a conversation, looks things up, has its amounts checked before they are shown, and writes its answer live.
- **Recording by chat**, in the app and in Telegram. It saves at once, with Undo and Edit.
- **Any date range**, in reports, accounts, transactions and the bills calendar.
- **Dates are right on Vercel.** Recurring rules no longer slide to another day.
- **The PIN is no longer readable** in the database or a backup.
- **Phones:** the transaction list scrolls freely to the end, and the logo shows while the app opens.

So the question changes. Finarc can now answer and record. What it can't do yet is **notice on its own**, **match the bank without effort**, or **look after itself**.

## 2. Where it should go

Three promises for the next version:

1. **"My data is safe, and I don't have to think about it."**
2. **"The numbers match my bank."**
3. **"It tells me before I ask."**

Every item is judged by one question: *does this save the owner a worry or a chore?*

## 3. Safety first

Small, and each protects something real. Do these before any feature.

| # | What | Why | Size |
|---|---|---|---|
| 1 | **Update Next.js** to the newest 14.2 release | The installed one is behind on security fixes, and the login relies on it. A small step within the same version, then the full set of checks. | S |
| 2 | **Lock the daily job** | See below. | S |
| 3 | **Keep secrets out of backups** | A backup file holds the AI and Telegram keys. Leave them out by default, or protect the file with a password. | S |
| 4 | **Automatic weekly backup** with a visible "last backup" date | A backup you have to remember isn't one. | M |
| 5 | **Backups in parts** | A vault with many files can go over Vercel's 4.5 MB limit and fail. | M |
| 6 | **Docker creates its tables** | A new Docker install starts with an empty database and fails. Use the same schema push as Vercel. | S |
| 7 | **Re-lock old vault files** | Files added before the document secret was set depend on the old database address. | S |

### Lock the daily job (kept for later, as agreed)

Once a day Vercel opens `/api/cron/notify`. It records recurring entries that are due, saves the portfolio's value and sends reminders. Without a secret, anyone who knows the address can set it off. They can't see or change anything, but they can trigger reminders and use up server time.

1. **Until then:** add `CRON_SECRET` in Vercel. Vercel sends it by itself and the app already checks it.
2. **In the app:** refuse the job when no secret is set and the app is on a public address. Home installs keep working as they do.
3. **Say so:** show "Daily reminders: on, last ran today" in Settings. Otherwise a missing secret would stop reminders without a word.

**To decide:** step 2 stops reminders on installs without a secret until one is added. Step 3 should come with it, not after.

## 4. Numbers you can trust

| # | What | Why | Size |
|---|---|---|---|
| 1 | **Match balance** | "My bank says ₹X." Finarc adds one correcting entry. Without it, small gaps build up until the numbers aren't believed. | S |
| 2 | **Statement import** | CSV first, then PDF. Duplicates found automatically, categories suggested from past choices. The biggest single saving of effort. | L |
| 3 | **Repair rules that slid** | Rules that moved to another day before the fix stay there, so nothing is paid twice. Show them once, with a button to put each back. | S |
| 4 | **Split a transaction** | One supermarket bill, three categories. | M |
| 5 | **Learn from corrections** | Move Swiggy to Dining Out twice and it goes there by itself. | S |

## 5. It tells you first

| # | What | How it should feel | Size |
|---|---|---|---|
| 1 | **Notifications on the phone** | From the app itself, for people without Telegram: a bill tomorrow, a budget about to run out. iPhones allow it once Finarc is on the Home Screen. | M |
| 2 | **The mascot brings the news** | It waits in the corner already holding a calendar when a bill is due. On phones this could one day replace the alert card. | S |
| 3 | **A sharper opening line** | An unusual charge, a subscription that went up, a budget that won't last the month. | M |
| 4 | **Sunday review** | One minute, five cards to swipe: kept, spent, biggest surprise, what's next, one suggestion. | M |
| 5 | **Subscriptions** | Found from the history, with the yearly cost and the ones that went up. | M |
| 6 | **Deposit maturity** | A reminder, then one tap to redeem or renew. | S |

## 6. The assistant, next steps

| # | What | Why | Size |
|---|---|---|---|
| 1 | **Record from a photo** | Drop a bill into the chat. The bot can already do this. | M |
| 2 | **Lent and borrowed by chat** | "Lent 2,000 to Rahul" is refused today and sent to Dues. | S |
| 3 | **Speak instead of typing** | Hold the button and talk. Best on the phone. | M |
| 4 | **Set things up** | "Budget 8,000 for food", "rent on the 3rd". Saved at once, with Undo. | M |
| 5 | **Knows the page** | On an account it talks about that account. | S |
| 6 | **Names hidden** | Sends "Account 1" instead of the real name to the provider. | S |

**Rule:** small things that can be undone are saved at once. It asks only when something is missing. It never moves real money.

## 7. Better on the phone

| # | What | Why | Size |
|---|---|---|---|
| 1 | **Shortcuts on the app icon** | Press and hold for Add expense, Ask, Transactions. Android first; iPhones don't offer this to web apps. | S |
| 2 | **Swipe a row** to edit or delete | One movement less than tapping it. | S |
| 3 | **A launch picture on iPhones** | Covers the moment before the page arrives, which the new opening screen can't. | S |
| 4 | **Working offline** | See the last known numbers, and add an expense that is sent later. | L |
| 5 | **A phone pass over every form** | Large fields, the right keyboard, the button always in reach. | M |

## 8. Smarter numbers

| # | What | Why | Size |
|---|---|---|---|
| 1 | **Yearly return (XIRR)** per holding and overall | "+12.9%" doesn't say over how long. | M |
| 2 | **"What if?"** | Drag a slider: save 5,000 more, prepay the loan, lose an income. Balance ahead redraws as you drag. | M |
| 3 | **Goals** | House, travel, emergency fund: a target, a date and what to put aside. | M |
| 4 | **Longer forecast** | Six or twelve months, counting deposits that mature. | S |
| 5 | **Tax view by financial year** | Gains, deductions, tax already taken. Only where the currency calls for it. | L |

## 9. Under the floor

Nobody sees these, but each makes the rest safer to build.

| # | What | Why | Size |
|---|---|---|---|
| 1 | **Checks on every push** | The tests exist but only run by hand. Run them before anything goes live. | S |
| 2 | **Error reporting** | Problems on the live site are found by the owner today. | S |
| 3 | **A fixed set of assistant questions** | Ask the same ones after every change, and compare with figures from the database. | S |
| 4 | **Split the largest screens** | Investments, account detail and budgets are each 800 to 1,300 lines. Settings has shown the way. | M |
| 5 | **Time zone setting** | Days are cut in India time. Needed before anyone abroad uses it. | M |

## 10. Suggested order

| Version | Theme | Contains |
|---|---|---|
| **1.3** | *Safe* | Section 3, checks on every push, error reporting |
| **1.4** | *It matches* | Match balance, repair slid rules, learn from corrections, split, lent and borrowed by chat |
| **1.5** | *It speaks first* | Phone notifications, mascot's news, opening line, subscriptions, deposit maturity |
| **1.6** | *Look ahead* | "What if?", XIRR, goals, longer forecast |
| **2.0** | *No typing* | Statement import, photos, voice, offline |

**If only three things get done:** section 3, match balance, and phone notifications.

## 11. How to know it's working

- A backup exists that is **less than a week old**, without anyone having made it.
- Balances match the bank at the end of every month **without hunting** for a difference.
- Recording an expense takes **under five seconds**.
- The assistant gets its fixed set of questions right **every time**.
- The owner opens the app because it **told them something**.

## 12. Questions for the owner

1. **Version 1.3 first?** It is the least exciting and the most useful. The alternative is to start with match balance alongside it.
2. **Statement import:** which bank first, and CSV or PDF? It decides most of the work.
3. **Notifications:** should the app replace Telegram reminders, or add to them?
4. **Will anyone else use it?** If so, the time zone setting and a guided first run move up.

## 13. Not planned, on purpose

- **Bank connections.** They cost money, differ by country, and mean holding other people's credentials. Statement import covers most of the need.
- **Moving real money.** Finarc records and advises. It never pays.
- **Shared accounts and roles.** It would change every table and every screen.
- **Investment advice.** It may show and compare. It doesn't tell anyone what to buy.
- **More mascots, themes or settings.** One strong choice is part of the product.

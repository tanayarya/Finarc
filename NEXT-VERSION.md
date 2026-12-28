# Finarc: next version plan

Updated 28 December 2026. It replaces the earlier plan and keeps what is still open from it.

**Size:** S = a day or less, M = a few days, L = a week or more, for one developer.

---

## 1. Where it should go

Today Finarc is an excellent **record**. You open it and see, beautifully, what already happened.

The next version should make it a **companion**: it notices, tells you early, and does the small jobs for you. Every item below is judged by one question: *does this save the owner a worry or a chore?*

Three promises for version 2:

1. **"It tells me before I need to ask."**
2. **"I say it once and it's recorded."**
3. **"I can trust the number."**

## 2. Fix first

Small, and each protects something real. Do these before any feature.

| # | What | Why | Size |
|---|---|---|---|
| 1 | **Docker creates its tables** | A new Docker install starts with an empty database and fails. It runs migrations, and the project has none. Use the same schema push as Vercel, and test a clean install. | S |
| 2 | **Store the PIN as a hash** | It is plain text in the database and in every backup. Hash it on the next change or successful unlock, so nobody has to do anything. | S |
| 3 | **Leave secrets out of backups** | A backup holds the AI and Telegram keys. Leave them out by default, or encrypt the file with a password. | S |
| 4 | **Close the daily job** | It accepts anyone if no secret is set. Create one automatically. | S |
| 5 | **Backups in parts** | A vault with many files can go over Vercel's 4.5 MB limit and fail. | M |
| 6 | **Re-lock old vault files** with the new secret | Files added before the secret was set depend on the old database address. | S |

## 3. The assistant, version 2

The biggest opportunity. It already looks special; now it should be special.

### 3.1 Better answers

| # | What | Why | Size |
|---|---|---|---|
| 1 | **Give it the right facts** | It knows budget limits but not what was spent, and nothing about categories, usual spending or bills ahead. Send it the same figures the cards use. *Biggest quality gain for the least work.* | S |
| 2 | **Memory within a conversation** | "And last month?" should work. Send the last few turns with each question. | S |
| 3 | **Let it look things up** | Instead of one fixed summary, give it a few safe, read-only tools: spending by category and period, search transactions, account history, forecast. It asks for what it needs, so answers are exact and less data is sent. | M |
| 4 | **Check its numbers** | Before showing a reply, compare each amount with the data it was given. If one doesn't match, don't show it. A finance assistant may be brief but must not be wrong. | M |
| 5 | **Answer as it writes** | Show the first words at once. Keep the settling digits; they suit this well. | M |

### 3.2 It does things

| # | What | How it should feel | Size |
|---|---|---|---|
| 1 | **Record from a sentence** | "250 coffee, HDFC card" shows a finished entry as a card. One tap saves it, one tap undoes it. The Telegram bot already understands this, so reuse that code. | M |
| 2 | **Record from a photo** | Drop a bill into the chat; the mascot holds the receipt while it reads. Also available in the bot already. | M |
| 3 | **Set things up** | "Budget 8,000 for food", "remind me about rent on the 3rd". Always a card to confirm. | M |
| 4 | **Speak instead of typing** | Hold the button and talk. Best on the phone. | M |

**Rule for all of these:** the assistant prepares, the person confirms. It never saves, moves or deletes anything alone.

### 3.3 It speaks first

| # | What | Size |
|---|---|---|
| 1 | **A daily line worth reading.** The opening sentence exists now. Teach it more: an unusual charge, a subscription that went up, a budget that will run out before the month does. | M |
| 2 | **Sunday review.** One minute, five cards you swipe through: kept, spent, biggest surprise, what's next, one suggestion. | M |
| 3 | **Knows the page.** On an account it talks about that account. On Investments, about the portfolio. | S |
| 4 | **The mascot shows the news.** It waits in the corner already holding a calendar if a bill is due, so you know before opening it. | S |

### 3.4 Keep it private

- Show, in one line, exactly what will be sent to the AI provider, with a link to the setting.
- Offer a "names hidden" mode that sends "Account 1" instead of the real name.
- Keep Ollama as the option where nothing leaves the owner's own machines.

## 4. Things people will miss

| # | What | Why | Size |
|---|---|---|---|
| 1 | **Match balance** | "My bank says ₹X." Finarc adds one correcting entry. Without it, small errors build up until the numbers can't be trusted. | S |
| 2 | **Statement import** | CSV first, then PDF, with duplicates found automatically. The biggest single saving of effort. | L |
| 3 | **Goals** | House, travel, emergency fund: a target, a date, and what to put aside each month. The hill could become the climb towards a goal. | M |
| 4 | **Subscriptions** | Find them from the history. Show the yearly cost and the ones that went up. | M |
| 5 | **Deposit maturity** | A reminder, then one tap to redeem or renew. | S |
| 6 | **Split a transaction** | One supermarket bill, three categories. | M |
| 7 | **Insurance** | Policies, cover, renewal dates, linked to vault files. | M |

## 5. Smarter numbers

| # | What | Why | Size |
|---|---|---|---|
| 1 | **Yearly return (XIRR)**, per holding and overall | "+12.8%" doesn't say over how long. This compares funds, deposits and shares fairly. | M |
| 2 | **"What if?"** | Drag a slider: save 5,000 more, prepay the loan, lose an income. Balance ahead and net worth redraw as you drag. A natural next step for charts the owner already loves. | M |
| 3 | **Longer forecast** | Six or twelve months instead of 90 days, counting deposits that mature. | S |
| 4 | **Foreign shares explained** | Split the gain into the share price and the exchange rate. | M |
| 5 | **Tax view by financial year** | Short and long term gains, deductions, tax already taken. Only where the currency calls for it. | L |
| 6 | **Charges before saving** | Show the total including trading charges in the form, not after. | S |

## 6. Welcome and everyday comfort

Now that a new install opens without a login, the first minute matters more.

| # | What | Size |
|---|---|---|
| 1 | **A first run led by the mascot.** Three steps: currency, first account, balance. Then it offers a PIN. It should feel like a conversation, not a form. | M |
| 2 | **"Try it with sample data"** on an empty app, removable in one tap. | M |
| 3 | **Time zone setting.** Days are cut in India time today. Needed before anyone abroad uses it. | M |
| 4 | **Working offline on the phone.** See the last known numbers, and add an expense that syncs later. | L |
| 5 | **Automatic weekly backup** with a visible "last backup" date. A backup you must remember isn't one. | M |

## 7. Suggested order

| Version | Theme | Contains |
|---|---|---|
| **1.2** | *Trust* | All of section 2, match balance, assistant facts and memory (3.1: 1 and 2) |
| **1.3** | *It does the work* | Record from a sentence and a photo, page awareness, the mascot's news, deposit reminders |
| **1.4** | *It speaks first* | Lookup tools and number checking, Sunday review, subscriptions, first run |
| **1.5** | *Look ahead* | "What if?", longer forecast, XIRR, goals |
| **2.0** | *No typing* | Statement import, voice, offline, tax view |

**If only three things get done:** give the assistant better facts, record from a sentence, match balance. They need the least work and change daily use the most.

## 8. How to know it's working

- Recording an expense takes **under five seconds**.
- The assistant's amounts match the app **every time**, measured with a fixed set of test questions.
- The owner opens the app because it **told them something**, not only to type something in.
- Balances match the bank at the end of every month without hunting for a difference.

## 9. Not planned, on purpose

- **Bank connections.** They cost money, differ by country, and mean holding other people's credentials. Statement import covers most of the need.
- **Moving real money.** Finarc records and advises. It never pays.
- **Shared accounts and roles.** It would change every table and every screen. Reconsider only if there is real demand.
- **Investment advice.** It may show and compare. It doesn't tell anyone what to buy.
- **More mascots, themes or settings.** One strong choice is part of the product.
- **Interest and dividend income by month as a chart.** The payouts are few and uneven, so it would be mostly empty.

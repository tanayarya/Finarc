# Finarc: product and handover

Everything a new developer or AI agent needs to continue this project. Written from the code as of 28 December 2026.

Read with it:
- **[TASTE.md](TASTE.md)**: how it must look and feel. Read it before changing anything on screen.
- **[NEXT-VERSION.md](NEXT-VERSION.md)**: what to build next, and why.
- **[README.md](README.md)**: how to install and deploy it.

---

## 1. What it is

Finarc is a personal finance app that one person hosts for themselves. It keeps accounts, spending, budgets, bills, investments, loans, money lent and borrowed, and documents in one place, and adds an AI assistant and a Telegram bot.

- **One owner per install.** There are no user accounts, no sign-up and no sharing.
- **The owner's own database.** Usually a free hosted Postgres with the app on Vercel.
- **Everything is configured inside the app.** `DATABASE_URL` is the only variable that must be set.
- **Built in India, usable anywhere.** It supports several currencies. Things that only make sense in India appear only when the currency is rupees, or when the person holds that kind of asset.

## 2. Rules that must not be broken

These come from the owner. Treat them as requirements.

**Safety**
1. The app is live with real money data. A change must not break a flow that works today.
2. Never test against the real database. Use a separate local one (section 11).
3. An update must never unlock an install that was locked, and never lock an open one by surprise.
4. Don't commit or push unless asked. A push to `main` deploys to production.
5. The repository is **public**. No real names, amounts, bank details, keys or addresses in code, tests, documents or commit messages.

**Behaviour**
6. Visual work changes the look only. Don't touch logic, endpoints, shortcuts or accessibility unless that is the task.
7. Don't create an "Uncategorised" bucket. An expense without a category goes to the existing catch-all ("Miscellaneous" or a close match). Categories are never created automatically.
8. Lending, borrowing, transfers and investment trades are not income or spending. No total may count them.
9. Money can't leave a savings, cash or investment account that doesn't hold it. Automatic entries skip this check on purpose.
10. The AI never supplies the numbers in a card. It chooses which card to show; the app fills it.
11. Nothing is ever saved from an AI's reading without the person being able to undo or correct it.

**Design**
12. Approved screens stay as they are. The list is in TASTE.md, section 4.
13. The logo files are used exactly as drawn.
14. References are for learning. Never copy them and never name them.

## 3. Stack

| Part | Choice |
|---|---|
| Framework | Next.js 14.2 (App Router), React 18, TypeScript |
| Styling | Tailwind 3.4 with CSS variables, Radix primitives, `lucide-react` icons |
| Motion | `motion/react` 12 |
| Data in the browser | SWR. The shared fetcher unwraps `{ data }` |
| Database | PostgreSQL through Prisma 5.22 |
| Money maths | `decimal.js`; stored as `Decimal(18,2)`, sent as strings |
| Validation | Zod, in `src/lib/validators.ts` |
| Prices | Yahoo Finance (shares, indices), mfapi.in (mutual funds), a gold and silver price source |
| Hosting | Vercel (main path) or Docker |

Every page is a client component that loads its data through `/api`. The pages themselves are static, so moving between them is quick.

## 4. Where things live

```
prisma/schema.prisma        All tables. There is no migrations folder: the schema is pushed.
src/app/(app)/              The pages: dashboard, accounts, transactions, recurring,
                            budgets, investments, vault, reports, settings
src/app/api/                All endpoints
src/middleware.ts           Refuses /api calls without a valid session cookie
src/lib/finance/            Pure rules and calculations (balances, budgets, cycles, habits…)
src/lib/services/           Work that touches the database or the outside world
src/lib/telegram/           Bot command parsing and entries
src/components/kit/         The design kit: cards, chips, money, logo, motion presets
src/components/charts/      Hand-made SVG charts
src/components/<area>/      Screens and dialogs for each area
src/components/ai/          The assistant
src/components/auth/        PIN screen and lock state
tests/unit/                 Fast tests with Node's own runner
tests/smoke/                Opens every page in a real browser
tests/demo/                 Creates the sample data
```

Conventions:
- Endpoints answer with `ok(data)` or `fail(message, status)` from `src/lib/api.ts`, inside `try/catch` with `handleError`.
- Put rules in `lib/finance` as plain functions so they can be tested. Keep components thin.
- Every amount on screen goes through `Amount`, `Masked` or `useMoney`, so currency and "hide amounts" work everywhere.
- Use colour tokens, never raw colours.
- Comments explain why, not what.

## 5. Data model

| Table | What it holds |
|---|---|
| `Account` | Savings, cash, credit card, loan or investment. Has an opening balance; cards have limit, statement day and due day; loans have principal and dates; savings can have an interest rate |
| `Transaction` | Income, expense, transfer, card payment or loan payment. **The single source of truth for balances** |
| `Category` | Income or expense, unique by name and kind |
| `RecurringRule` | A repeating transaction, with skipped dates and pause |
| `Budget` | One per category and period |
| `Holding`, `Trade` | Investments and everything bought, sold or paid out |
| `PortfolioSnapshot` | One portfolio value per day |
| `Due` | Money lent or borrowed, and how much is settled |
| `VaultDocument` | Encrypted files, optionally linked to an account, holding, transaction or due |
| `AppSetting` | Key and value pairs for everything else: currency, PIN, AI keys, Telegram, alert markers, target mix |

### How balances work

Balances are never stored. They are worked out from the opening balance and the transactions (`src/lib/finance/balances.ts`):

- **Savings, cash, investment:** opening + income + transfers in, minus expenses, transfers out, and card and loan payments.
- **Credit card:** what is owed = opening + purchases on the card, minus payments to it.
- **Loan:** what is owed = opening, minus payments to it.

`ledger-effect.ts` repeats the same rules in the browser for charts. **Change one, change both.** Tests compare them.

### What counts as income or spending

One rule in `analytics.ts` (`flowOf`, `summariseFlows`) is shared by every total. It leaves out investment trades, money lent or borrowed (linked through the `dueTransactionLinks` setting), and transfers. Income that lands on a credit card is a refund, not income.

### Dates

All days and months are cut in **India time** (`FINANCE_TIME_ZONE` in `src/lib/finance/dates.ts`), whatever the server's clock says. Use the helpers in that file, not raw date maths.

## 6. Features today

**Dashboard.** Greeting with a small deck of alerts, period switch, net worth, cash runway, income and spending, budgets, categories, upcoming bills, balance ahead (90 days), portfolio, recent activity, and items waiting for review such as interest and matured deposits.

**Accounts.** Overview and a detail page for each type. Cards show statement cycles and use of the limit; loans show a payoff plan with an "extra payment" slider.

**Transactions.** Search, filters, quick add, simple sums inside the amount field, and a Dues tab.

**Recurring.** Rules, a monthly bills calendar, SIPs and automatic card payments. Rules that have fallen due are recorded when the dashboard loads and by the daily job.

**Budgets.** Weekly, monthly or yearly, with pace.

**Investments.** Shares, funds, gold, silver, bonds, deposits, provident fund; charges; comparison with an index that follows the currency; target mix; money coming back.

**Reports.** Overview, spending (including growing habits), cash flow and wealth.

**Vault.** Encrypted documents with a download-everything option.

**Settings.** Theme, currency, security, trading charges, notifications, AI, data.

**Phone.** Installable, with its own navigation, safe areas and haptics on Android.

**Privacy.** One eye button hides every amount in the app.

## 7. Security and the PIN

The lock lives in `src/lib/services/app-lock.ts`. Read it before changing anything here.

- **New installs have no login.** The owner can set a six-digit PIN in Settings → Security.
- **Older installs stay locked.** They used `123456` by default without storing it. If an install has data and no recorded choice, that PIN is stored once and the app stays locked.
- **The PIN is kept as a salted scrypt hash** (`services/pin-hash.ts`). One saved as plain digits by an older version or an old backup is replaced the first time it is read.
- **Locked means a `pin` row exists.** `appLock = "off"` records that being open was chosen.
- **If the database can't be read, the app stays locked.**
- **Sessions** are signed cookies checked in the middleware. With a PIN they last 12 hours. Without one, every visitor gets a 15-minute "open" pass that the page renews while in use.
- **Setting a PIN** keeps the current browser signed in and shuts out others when their pass runs out, within 15 minutes. Exports, imports, clearing data and all unlock settings refuse old open passes immediately (`refuseOpenPass`).
- **Restoring a backup** uses the PIN inside the backup if there is one. Otherwise the install keeps the lock it had.
- **An authenticator app and security keys** can be added once a PIN exists.
- **An open app on a public address** shows one dismissible reminder in the alert deck. It never appears on a local or home-network address.

Other protection: vault files are encrypted with AES, using `FINARC_DOCUMENT_SECRET` if set. The daily job and the Telegram webhook accept a secret if one is set (`FINARC_CRON_SECRET`, `FINARC_TELEGRAM_WEBHOOK_SECRET`). The Telegram bot answers only the configured chat.

## 8. The assistant

| File | Role |
|---|---|
| `assistant.tsx` | The corner button, the window, the conversation, the input |
| `welcome.tsx` | The first screen: opening line, the hill, four questions |
| `flight.tsx` | Opening and closing motion |
| `mascot.tsx` | The character. Its images are in `public/mascot`, rendered from the 3D shapes in `scripts/mascot` |
| `digits.tsx` | The number chart while waiting, and text that settles out of digits |
| `answer-cards.tsx` | Nine cards drawn from the app's data |
| `entry-card.tsx` | An entry the assistant saved, with category, account, Undo and Edit |
| `src/lib/chat-memory.ts` | Keeps the conversation for this tab |
| `src/lib/briefing.ts` | Chooses the opening line, and the shape of the hill |
| `src/lib/ai-cards.ts` | Reads the model's reply and picks cards |
| `src/lib/ai-check.ts`, `ai-release.ts` | Check every amount against the data, and let checked sentences through as they are written |
| `services/assistant.ts` | The instructions and the whole path from question to answer. The app and the bot share it |
| `services/ai-facts.ts` | What the model is told, and what it can look up |
| `services/ai-record.ts` | Saving, changing and removing entries, with their limits |
| `services/ai-talk.ts` | The conversation with OpenAI, Gemini or Ollama, lookups included |
| `src/lib/ai-models.ts`, `services/ai.ts` | Providers, model lists, single calls |
| `src/app/api/ai/chat/route.ts` | The endpoint; streams when asked to |

**How an answer is made**
1. The question goes to `/api/ai/chat` with the last 12 questions and answers.
2. The server adds a snapshot of the figures: accounts, investments with what was paid kept apart from what they are worth, 12 months of income and spending, budgets, bills ahead.
3. For anything else the model calls read-only lookups, such as `money_flow` or `find_transactions`.
4. Every amount in the reply must be in the data, or be a plain sum of amounts that are. If one isn't, the model is asked once to look again. Nothing unchecked is shown while the answer is being written.
5. The reply ends with `NEXT:` (questions to tap) and `SHOW:` (up to two cards). `readReply` removes both. The browser draws the cards from `/api/dashboard`, never from the model's text.
6. If the AI can't be reached, cards are chosen from the words in the question, so the person still gets an answer.

**Recording.** "250 coffee, HDFC card" is saved at once, through `createTransaction` like everything else, and shown with Undo and Edit. Nothing asks to confirm, so the limits are in code: only an amount the person wrote, no future days, never twice for one message, and only entries of the same conversation can be changed by asking.

**Opening line, in order:** a bill due by tomorrow, a budget that is over, a budget near its limit, how the month is going, nothing recorded yet, no accounts yet.

**The hill:** the running total of this month's spending, one step per day. The mascot always stands at today's height, so its place doesn't depend on the data.

**Providers:** OpenAI, Gemini and Ollama. Model lists come live from the provider once a key is saved. Ollama must be reachable from the server, so it doesn't work from Vercel unless exposed.

**Privacy setting:** by default the AI sees balances, holdings, budgets, upcoming bills, and totals by month and category. "Share full transaction details" also lets it look up single transactions and the names of people money was lent to. Earlier questions and answers in a conversation go along with each new one. OpenAI is asked not to store anything.

**Known limits**
- The conversation is kept for one browser tab and goes when it closes.
- Money lent or borrowed can't be recorded by chat.

## 9. Telegram bot

Works without AI: `/add`, `/transfer`, `/paycard`, `/lent`, `/borrowed`, `/got`, `/repaid`, `/undo`, `/today`, `/week`, `/month`, `/balance`, `/card`, `/budget`, `/dues`. Replies have buttons to change the category or account, or undo.

With an AI key: plain sentences that record or ask, and photos of bills. It is the same assistant as in the app. It remembers the last 8 messages for 6 hours, so "make it 300" or "and last month?" work; `/new` forgets them. A message Telegram sends twice is handled once.

It also sends reminders: card dues, budgets, recurring payments, dues, low balance, a weekly summary, market news and IPOs. Each can be turned off.

## 10. Deploying

**Vercel.** A push to `main` builds and deploys. `vercel-build` runs `prisma db push` on production only, so the tables follow the schema. If a change would delete data the build stops and the old version stays live. The daily job is set in `vercel.json`.

**Schema changes** must therefore be additive: new optional columns or new tables. Prefer an `AppSetting` for small things.

**Docker. Currently broken for new installs:** `docker-compose.yml` runs `prisma migrate deploy`, but there is no migrations folder, so no tables are created. See NEXT-VERSION.md.

## 11. Working on it

```bash
npm install
npm run demo:seed     # once: fills a local "finarc_sample_demo" database
npm run demo          # http://localhost:3000, PIN 123456
```

The sample data is a year of an invented household. The scripts refuse any database whose name doesn't end in `_demo` or `_smoke`.

The development server builds each page on its first visit, so the first click on every page is slow. The finished build isn't. Judge speed on `npm run build && npm start`.

### Checks before saying "done"

| Check | Command |
|---|---|
| Types | `npx tsc --noEmit -p .` |
| Unit tests (147) | `npm test` |
| Every page, phone and desktop, in a real browser | `SMOKE_URL=http://localhost:3100 SMOKE_PIN=123456 SMOKE_THEME=light npm run test:pages`, then again with `dark` |
| Production build | `npm run build` |

The page test fails on crashes, console errors, failed calls and sideways overflow. Run it against a database with data **and** an empty one. Never point it at real data.

Then look at the screens yourself. Most problems the owner has reported were visible ones that tests can't catch: a duplicate mascot, a cut-off label, a close button that scrolled away.

Good to know:
- Don't build in the project folder while the development server is running; both write to `.next`. Build in a copy.
- That copy needs its own `node_modules`. Don't link to the original: the build can delete through the link.
- Sign-in is limited to 12 tries in 5 minutes, so automated checks should reuse one session.
- ESLint isn't set up in the project.

## 12. Known gaps

Real, checked in the code, not yet fixed:

1. **Docker installs get no tables** (section 10).
2. **API keys are stored as plain text** in `AppSetting`, and a backup file contains them. Treat backups as secret. The PIN is hashed, but six digits can be found by trying them all, given time.
3. **India time is fixed.** For someone elsewhere, days change at the wrong hour.
4. **Backups are one response.** Vercel limits these to about 4.5 MB, so a vault with many files can fail to export.
5. **Vault files without `FINARC_DOCUMENT_SECRET`** are tied to the database address. Changing it makes them unreadable.
6. **The daily job is open** if no cron secret is set. It only triggers reminders and due entries, but it should be closed.
7. **No error reporting.** Problems on the live site are found by the owner.

## 13. Words used in the code

| Word | Meaning |
|---|---|
| Due | Money lent to or borrowed from a person |
| SIP | A regular investment into a fund |
| Runway | How long cash would last at the usual pace |
| Usual spending | The middle of the last three 30-day periods, so one big purchase doesn't count as a habit |
| Materialise | Turn a recurring rule that has fallen due into a real transaction |
| Shell | The sidebar and top bar around the page |
| Attention deck | The small stack of alerts beside the greeting |

/**
 * A year of realistic Indian household finances for looking at the app: banks,
 * cards, loans, salary, spending, budgets, dues, and a portfolio over ₹1 crore
 * priced with real market history. Run it with `scripts/demo.sh seed`.
 *
 * Runs ONLY against a database whose name ends in "_demo". Everything goes
 * through the app's own services in date order, so its rules are exercised too.
 * People and account details are invented; there is no `pin` row, so the
 * default PIN applies.
 */
import { addDays, addMonths, startOfMonth } from "date-fns";

if (!/\/[A-Za-z0-9_]+_demo(\?|$)/.test(process.env.DATABASE_URL ?? "")) {
  console.error("Refusing to seed: DATABASE_URL must point at a *_demo database.");
  process.exit(1);
}

const NOW = new Date();
const MONTHS = 12;
/** First day of the story: the 1st of the month, a year back. */
const START = startOfMonth(addMonths(NOW, -MONTHS));
const key = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** Day `d` of story month `m` (0 = first month), at a believable hour. */
const on = (m: number, d: number, hour = 11) => new Date(START.getFullYear(), START.getMonth() + m, d, hour, 17);

// Same data on every run.
let state = 20261224;
const rand = () => {
  state = (state + 0x6d2b79f5) >>> 0;
  let t = Math.imul(state ^ (state >>> 15), state | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const between = (a: number, b: number) => a + (b - a) * rand();
const rupees = (a: number, b: number) => Math.round(between(a, b));
const pick = <T,>(items: readonly T[]) => items[Math.floor(rand() * items.length)];

/* ── Market history ───────────────────────────────────────────────────────── */

type Series = Map<string, number>;
const YAHOO = ["RELIANCE.NS", "HDFCBANK.NS", "TCS.NS", "INFY.NS", "ITC.NS", "LT.NS", "BHARTIARTL.NS", "NIFTYBEES.NS", "AAPL", "NVDA", "INR=X", "GC=F", "SI=F"];
const FUNDS = ["122639", "118989", "120503"];

async function loadPrices() {
  const { default: YahooFinance } = await import("yahoo-finance2");
  const yahoo = new (YahooFinance as unknown as new (o: object) => {
    chart: (s: string, o: object) => Promise<{ quotes: Array<{ date: Date; close: number | null }> }>;
  })({ suppressNotices: ["yahooSurvey", "ripHistorical"] });
  const prices = new Map<string, Series>();
  await Promise.all([
    ...YAHOO.map(async (symbol) => {
      const chart = await yahoo.chart(symbol, { period1: addDays(START, -10), interval: "1d" });
      prices.set(symbol, new Map(chart.quotes.filter((q) => q.close).map((q) => [key(q.date), q.close!])));
    }),
    ...FUNDS.map(async (code) => {
      const res = await fetch(`https://api.mfapi.in/mf/${code}`);
      const rows = ((await res.json()) as { data: Array<{ date: string; nav: string }> }).data;
      const from = key(addDays(START, -10));
      prices.set(
        code,
        new Map(
          rows
            .map((r) => [r.date.split("-").reverse().join("-"), Number(r.nav)] as const)
            .filter(([d, v]) => d >= from && v > 0),
        ),
      );
    }),
  ]);
  /** Last known price on or before the day. */
  const at = (symbol: string, day: Date) => {
    const series = prices.get(symbol);
    for (let i = 0; i < 15; i += 1) {
      const v = series?.get(key(addDays(day, -i)));
      if (v) return v;
    }
    throw new Error(`No price for ${symbol} near ${key(day)}`);
  };
  const OUNCE = 31.1035;
  return (symbol: string, day: Date) => {
    if (symbol === "GOLD") return (at("GC=F", day) * at("INR=X", day)) / OUNCE;
    if (symbol === "SILVER") return (at("SI=F", day) * at("INR=X", day)) / OUNCE;
    if (symbol === "AAPL" || symbol === "NVDA") return at(symbol, day) * at("INR=X", day);
    return at(symbol, day);
  };
}

/** A tiny but valid one-page PDF. */
function pdf(title: string, lines: string[]) {
  const text = [title, "", ...lines].map((l, i) => `BT /F1 ${i ? 11 : 18} Tf 60 ${770 - i * 24} Td (${l.replace(/[()\\]/g, "\\$&")}) Tj ET`).join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const offsets = objects.map((o, i) => {
    const at = out.length;
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
    return at;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

async function main() {
  const { prisma } = await import("@/lib/prisma");
  const { createTransaction } = await import("@/lib/services/transactions");
  const { buyInvestment, sellInvestment, recordDividendOrInterest, currentHoldingValue, getPortfolioSummary } = await import("@/lib/services/investments");
  const { createRecurringRule, materializeDueRecurring } = await import("@/lib/services/recurring");
  const { createDue, settleDue } = await import("@/lib/services/dues");
  const { pendingSavingsInterestReviews, approveSavingsInterest } = await import("@/lib/services/savings-interest");
  const { pendingBondInterestReviews, approveBondInterest } = await import("@/lib/services/bond-interest");
  const { encryptVaultFile } = await import("@/lib/services/document-vault");
  const { Decimal } = await import("decimal.js");

  if ((await prisma.account.count()) > 0) {
    console.log("The demo database already has data; nothing to do.");
    return;
  }
  const price = await loadPrices();
  const p2 = (symbol: string, day: Date) => Math.round(price(symbol, day) * 100) / 100;

  /* ── Accounts, categories, budgets ── */

  await prisma.appSetting.createMany({ data: [{ key: "currency", value: "INR" }] });

  const category = async (name: string, kind: "INCOME" | "EXPENSE", color: string) =>
    (await prisma.category.create({ data: { name, kind, color, createdAt: START } })).id;
  const C = {
    groceries: await category("Groceries", "EXPENSE", "#22c55e"),
    dining: await category("Dining Out", "EXPENSE", "#f97316"),
    shopping: await category("Shopping", "EXPENSE", "#a855f7"),
    fuel: await category("Fuel & Transport", "EXPENSE", "#6366f1"),
    rent: await category("Rent", "EXPENSE", "#64748b"),
    utilities: await category("Utilities", "EXPENSE", "#06b6d4"),
    subs: await category("Subscriptions", "EXPENSE", "#facc15"),
    health: await category("Health", "EXPENSE", "#ef4444"),
    travel: await category("Travel", "EXPENSE", "#0ea5e9"),
    education: await category("Education", "EXPENSE", "#84cc16"),
    insurance: await category("Insurance", "EXPENSE", "#14b8a6"),
    gifts: await category("Gifts & Festivals", "EXPENSE", "#ec4899"),
    home: await category("Home & Repairs", "EXPENSE", "#b45309"),
    tax: await category("Taxes", "EXPENSE", "#78716c"),
    misc: await category("Miscellaneous", "EXPENSE", "#94a3b8"),
  };
  const I = {
    salary: await category("Salary", "INCOME", "#22c55e"),
    bonus: await category("Bonus", "INCOME", "#16a34a"),
    freelance: await category("Freelance", "INCOME", "#0ea5e9"),
    rental: await category("Rental Income", "INCOME", "#f59e0b"),
    refund: await category("Refund", "INCOME", "#94a3b8"),
  };

  const account = async (data: Omit<Parameters<typeof prisma.account.create>[0]["data"], "currency">) =>
    (await prisma.account.create({ data: { currency: "INR", createdAt: START, ...data } as never })).id;
  const A = {
    hdfc: await account({ name: "HDFC Salary Account", type: "SAVINGS", institution: "HDFC Bank", openingBalance: "940000", savingsInterestRate: "2.75", savingsInterestFrequency: "QUARTERLY", color: "#1d4ed8" }),
    icici: await account({ name: "ICICI Savings", type: "SAVINGS", institution: "ICICI Bank", openingBalance: "615000", savingsInterestRate: "2.75", savingsInterestFrequency: "QUARTERLY", color: "#ea580c" }),
    sbi: await account({ name: "SBI Emergency Fund", type: "SAVINGS", institution: "State Bank of India", openingBalance: "780000", savingsInterestRate: "2.5", savingsInterestFrequency: "QUARTERLY", color: "#0284c7" }),
    cash: await account({ name: "Cash Wallet", type: "CASH", openingBalance: "14500", color: "#16a34a" }),
    zerodha: await account({ name: "Zerodha Funds", type: "INVESTMENT", institution: "Zerodha", openingBalance: "260000", color: "#7c3aed" }),
    regalia: await account({ name: "HDFC Regalia Gold", type: "CREDIT", institution: "HDFC Bank", openingBalance: "0", creditLimit: "500000", statementDay: 14, dueDay: 4, color: "#a16207" }),
    axis: await account({ name: "Axis ACE", type: "CREDIT", institution: "Axis Bank", openingBalance: "0", creditLimit: "250000", statementDay: 20, dueDay: 9, color: "#be123c" }),
    cashback: await account({ name: "SBI Cashback Card", type: "CREDIT", institution: "SBI Card", openingBalance: "0", creditLimit: "180000", statementDay: 2, dueDay: 22, color: "#0369a1" }),
    home: await account({ name: "SBI Home Loan", type: "LOAN", institution: "State Bank of India", openingBalance: "3860000", loanPrincipal: "4500000", loanStartDate: addMonths(START, -31), loanEndDate: addMonths(START, 149), color: "#475569" }),
    car: await account({ name: "Kotak Car Loan", type: "LOAN", institution: "Kotak Mahindra Bank", openingBalance: "548000", loanPrincipal: "900000", loanStartDate: addMonths(START, -20), loanEndDate: addMonths(START, 40), color: "#dc2626" }),
  };
  await prisma.appSetting.createMany({
    data: [
      { key: "defaultAccountId", value: A.hdfc },
      { key: "defaultInvestmentAccountId", value: A.zerodha },
    ],
  });

  for (const [name, categoryId, amount, period] of [
    ["Groceries", C.groceries, 22000, "MONTHLY"],
    ["Dining Out", C.dining, 12000, "MONTHLY"],
    ["Shopping", C.shopping, 18000, "MONTHLY"],
    ["Fuel & Transport", C.fuel, 11000, "MONTHLY"],
    ["Utilities", C.utilities, 9000, "MONTHLY"],
    ["Subscriptions", C.subs, 2500, "MONTHLY"],
    ["Health", C.health, 7000, "MONTHLY"],
    ["Gifts & Festivals", C.gifts, 60000, "YEARLY"],
    ["Travel", C.travel, 250000, "YEARLY"],
    ["Insurance", C.insurance, 95000, "YEARLY"],
  ] as const) {
    await prisma.budget.create({ data: { name, categoryId, amount: String(amount), period, startDate: START, createdAt: START } });
  }

  /* ── The year, as dated events run in order ── */

  const events: Array<{ at: Date; run: () => Promise<unknown> }> = [];
  const plan = (at: Date, run: () => Promise<unknown>) => {
    if (at >= START && at <= NOW) events.push({ at, run });
  };
  const spend = (at: Date, accountId: string, categoryId: string | null, amount: number, description: string, extra: object = {}) =>
    plan(at, () => createTransaction({ type: "EXPENSE", amount: amount.toFixed(2), occurredAt: at, accountId, categoryId, description, ...extra }));
  const earn = (at: Date, accountId: string, categoryId: string | null, amount: number, description: string) =>
    plan(at, () => createTransaction({ type: "INCOME", amount: amount.toFixed(2), occurredAt: at, accountId, categoryId, description }));
  const move = (at: Date, fromAccountId: string, toAccountId: string, amount: number, description: string) =>
    plan(at, () => createTransaction({ type: "TRANSFER", amount: amount.toFixed(2), occurredAt: at, fromAccountId, toAccountId, description }));

  type Buy = Parameters<typeof buyInvestment>[0];
  const NAMES: Record<string, Pick<Buy, "type" | "assetClass" | "name">> = {
    "RELIANCE.NS": { type: "STOCK", assetClass: "STOCKS_INDIA", name: "Reliance Industries" },
    "HDFCBANK.NS": { type: "STOCK", assetClass: "STOCKS_INDIA", name: "HDFC Bank" },
    "TCS.NS": { type: "STOCK", assetClass: "STOCKS_INDIA", name: "Tata Consultancy Services" },
    "INFY.NS": { type: "STOCK", assetClass: "STOCKS_INDIA", name: "Infosys" },
    "ITC.NS": { type: "STOCK", assetClass: "STOCKS_INDIA", name: "ITC" },
    "LT.NS": { type: "STOCK", assetClass: "STOCKS_INDIA", name: "Larsen & Toubro" },
    "BHARTIARTL.NS": { type: "STOCK", assetClass: "STOCKS_INDIA", name: "Bharti Airtel" },
    AAPL: { type: "STOCK", assetClass: "STOCKS_US", name: "Apple Inc." },
    NVDA: { type: "STOCK", assetClass: "STOCKS_US", name: "NVIDIA Corporation" },
    "NIFTYBEES.NS": { type: "STOCK", assetClass: "ETF", name: "Nippon India ETF Nifty 50 BeES" },
    "122639": { type: "MUTUAL_FUND", assetClass: "MUTUAL_FUND", name: "Parag Parikh Flexi Cap Fund - Direct Growth" },
    "118989": { type: "MUTUAL_FUND", assetClass: "MUTUAL_FUND", name: "HDFC Mid Cap Fund - Direct Growth" },
    "120503": { type: "MUTUAL_FUND", assetClass: "MUTUAL_FUND", name: "Axis ELSS Tax Saver - Direct Growth" },
    GOLD: { type: "COMMODITY", assetClass: "GOLD", name: "Gold 24K" },
    SILVER: { type: "COMMODITY", assetClass: "SILVER", name: "Silver" },
  };
  /** `ownedAt`: already held before the app, bought at this share of the price on that day. */
  const buy = (at: Date, symbol: string, units: number, accountId: string, ownedAt?: number) =>
    plan(at, () =>
      buyInvestment({ ...NAMES[symbol], symbol, units, pricePerUnit: Math.round(p2(symbol, at) * (ownedAt ?? 1) * 100) / 100, occurredAt: at, accountId, applyCharges: false, skipTransaction: ownedAt !== undefined }),
    );
  const sell = (at: Date, symbol: string, units: number) =>
    plan(at, async () => {
      const h = await prisma.holding.findFirstOrThrow({ where: { symbol, archived: false } });
      await sellInvestment({ holdingId: h.id, units, pricePerUnit: p2(symbol, at), occurredAt: at, applyCharges: false });
    });
  const dividend = (at: Date, symbol: string, amount: number) =>
    plan(at, async () => {
      const h = await prisma.holding.findFirstOrThrow({ where: { symbol, archived: false } });
      await recordDividendOrInterest(h.id, amount, at);
    });
  const deposit = (at: Date, name: string, amount: number, accountId: string, rate: number, freq: Buy["interestFreq"], maturityDate: Date, existing = false) =>
    plan(at, () =>
      buyInvestment({ type: "FIXED_DEPOSIT", assetClass: "FIXED_DEPOSIT", symbol: name.replace(/\s+/g, "-").toUpperCase(), name, units: amount, pricePerUnit: 1, occurredAt: at, accountId, interestRate: rate, interestFreq: freq, maturityDate, applyCharges: false, skipTransaction: existing }),
    );
  const bond = (at: Date, name: string, amount: number, accountId: string, rate: number, freq: Buy["interestFreq"], day: number | null, maturityDate: Date) =>
    plan(at, () =>
      buyInvestment({ type: "BOND", assetClass: "BOND", symbol: name.replace(/\s+/g, "-").toUpperCase(), name, units: amount, pricePerUnit: 1, occurredAt: at, accountId, interestRate: rate, interestFreq: freq, bondPayoutDay: day, bondTdsRate: 10, maturityDate, applyCharges: false }),
    );

  // What was already owned when the app was set up.
  buy(on(0, 1), "RELIANCE.NS", 320, A.zerodha, 0.82);
  buy(on(0, 1), "HDFCBANK.NS", 450, A.zerodha, 0.78);
  buy(on(0, 1), "TCS.NS", 110, A.zerodha, 0.96);
  buy(on(0, 1), "INFY.NS", 180, A.zerodha, 0.88);
  buy(on(0, 1), "ITC.NS", 900, A.zerodha, 0.9);
  buy(on(0, 1), "AAPL", 32, A.zerodha, 0.66);
  buy(on(0, 1), "NIFTYBEES.NS", 1400, A.zerodha, 0.74);
  buy(on(0, 1), "122639", 13500, A.icici, 0.68);
  buy(on(0, 1), "118989", 2900, A.icici, 0.71);
  buy(on(0, 1), "GOLD", 85, A.icici, 0.62);
  deposit(on(0, 1), "SBI Fixed Deposit", 600000, A.sbi, 6.8, "ON_MATURITY", addMonths(NOW, 7), true);
  plan(on(0, 1), () =>
    buyInvestment({ type: "PROVIDENT_FUND", assetClass: "PROVIDENT_FUND", symbol: "PROVIDENT_FUND", name: "Employee Provident Fund", units: 1, pricePerUnit: 1420000, occurredAt: on(0, 1), accountId: A.hdfc, applyCharges: false, skipTransaction: true }),
  );

  // Recurring rules start in the past; the app's own engine records each one as it falls due.
  const rule = (startDate: Date, input: Omit<Parameters<typeof createRecurringRule>[0], "startDate" | "interval">) =>
    plan(on(0, 1), () => createRecurringRule({ ...input, startDate, interval: 1 }));
  // After the April raise the salary is a rule, so forecasts count it.
  rule(on(4, 1), { name: "Salary credit", type: "INCOME", amount: "318000", frequency: "MONTHLY", accountId: A.hdfc, categoryId: I.salary });
  rule(on(0, 3), { name: "House rent", type: "EXPENSE", amount: "38000", frequency: "MONTHLY", accountId: A.hdfc, categoryId: C.rent });
  rule(on(0, 5), { name: "SBI Home Loan EMI", type: "LOAN_PAYMENT", amount: "41500", frequency: "MONTHLY", accountId: A.hdfc, toAccountId: A.home });
  rule(on(0, 7), { name: "Kotak Car Loan EMI", type: "LOAN_PAYMENT", amount: "17800", frequency: "MONTHLY", accountId: A.hdfc, toAccountId: A.car });
  rule(on(0, 6), { name: "Netflix", type: "EXPENSE", amount: "649", frequency: "MONTHLY", accountId: A.regalia, categoryId: C.subs });
  rule(on(0, 11), { name: "Spotify & YouTube Premium", type: "EXPENSE", amount: "328", frequency: "MONTHLY", accountId: A.axis, categoryId: C.subs });
  rule(on(0, 16), { name: "Cult.fit membership", type: "EXPENSE", amount: "1650", frequency: "MONTHLY", accountId: A.regalia, categoryId: C.health });
  rule(on(0, 8), { name: "Airtel Fiber", type: "EXPENSE", amount: "1179", frequency: "MONTHLY", accountId: A.axis, categoryId: C.utilities });
  rule(on(0, 10), { name: "Flat rent received", type: "INCOME", amount: "26000", frequency: "MONTHLY", accountId: A.icici, categoryId: I.rental });
  rule(on(1, 4), { name: "HDFC Regalia autopay", type: "CREDIT_PAYMENT", frequency: "MONTHLY", accountId: A.hdfc, toAccountId: A.regalia });
  rule(on(1, 9), { name: "Axis ACE autopay", type: "CREDIT_PAYMENT", frequency: "MONTHLY", accountId: A.icici, toAccountId: A.axis });
  rule(on(0, 22), { name: "SBI Cashback autopay", type: "CREDIT_PAYMENT", frequency: "MONTHLY", accountId: A.hdfc, toAccountId: A.cashback });

  // Recurring deposit: first instalment by hand, the rest by its rule (as the form does).
  const rdStart = on(2, 12);
  const rdEnd = addMonths(rdStart, 24);
  plan(rdStart, async () => {
    const { holding } = await buyInvestment({ type: "FIXED_DEPOSIT", assetClass: "RECURRING_DEPOSIT", symbol: "ICICI-RECURRING-DEPOSIT", name: "ICICI Recurring Deposit", units: 15000, pricePerUnit: 1, occurredAt: rdStart, accountId: A.icici, interestRate: 6.9, interestFreq: "ON_MATURITY", maturityDate: rdEnd, applyCharges: false });
    await createRecurringRule({ name: "RD: ICICI Recurring Deposit", type: "EXPENSE", amount: "15000", frequency: "MONTHLY", interval: 1, startDate: addMonths(rdStart, 1), endDate: rdEnd, accountId: A.icici, holdingId: holding.id });
  });

  for (let m = 0; m <= MONTHS; m += 1) {
    const month = (START.getMonth() + m) % 12; // 0 = January
    if (m < 4) earn(on(m, 1, 9), A.hdfc, I.salary, 285000, "Salary credit");
    move(on(m, 2, 10), A.hdfc, A.zerodha, m < 4 ? 40000 : 55000, "To Zerodha");
    move(on(m, 2, 12), A.hdfc, A.icici, 30000, "Monthly savings");
    move(on(m, 4, 18), A.hdfc, A.cash, 8000, "ATM withdrawal");

    // Fund SIPs on the 5th and 15th at that day's NAV.
    for (const [day, code, amount] of [[5, "122639", 25000], [15, "118989", 12000]] as const) {
      const at = on(m, day, 12);
      plan(at, async () => {
        const nav = price(code, at);
        const { trade } = await buyInvestment({ ...NAMES[code], symbol: code, units: Math.round((amount / nav) * 1000) / 1000, pricePerUnit: nav, occurredAt: at, accountId: A.icici, applyCharges: false });
        await prisma.trade.update({ where: { id: trade!.id }, data: { action: "SIP_BUY" } });
      });
    }

    const summer = month >= 3 && month <= 6;
    const festive = month === 9 || month === 10;
    spend(on(m, 8, 19), A.hdfc, C.utilities, rupees(2100, 3000) + (summer ? 2600 : 0), "BESCOM electricity bill");
    spend(on(m, 12, 10), A.axis, C.utilities, 899, "Jio postpaid");
    for (const d of [3, 9, 15, 21, 27]) spend(on(m, d, 20), pick([A.axis, A.regalia, A.cashback]), C.groceries, rupees(2400, 5200), pick(["BigBasket", "DMart", "Blinkit", "Zepto", "Reliance Smart"]));
    for (const d of [6, 13, 19, 25]) spend(on(m, d, 21), pick([A.regalia, A.axis, A.cash]), C.dining, rupees(650, festive ? 5200 : 3400), pick(["Swiggy", "Zomato", "Truffles", "Barbeque Nation", "Third Wave Coffee"]));
    for (const d of [5, 18]) spend(on(m, d, 9), pick([A.axis, A.regalia]), C.fuel, rupees(2600, 4100), pick(["Indian Oil", "HP Petrol Pump", "Shell"]));
    spend(on(m, 23, 18), A.cash, C.fuel, rupees(320, 900), pick(["Namma Metro recharge", "Ola", "Uber"]));
    for (const d of [10, 24]) if (festive || rand() > 0.25) spend(on(m, d, 16), pick([A.cashback, A.regalia]), C.shopping, rupees(1800, festive ? 24000 : 9500), pick(["Amazon", "Flipkart", "Myntra", "Decathlon", "Croma"]));
    if (rand() > 0.4) spend(on(m, 17, 13), pick([A.cash, A.axis]), C.health, rupees(450, 3800), pick(["Apollo Pharmacy", "Dentist", "Dr Lal PathLabs"]));
    if (rand() > 0.5) spend(on(m, 28, 12), A.cash, null, rupees(200, 1500), pick(["Haircut", "Courier", "Donation"]));
    if (rand() > 0.35) earn(on(m, rupees(11, 26), 15), A.icici, I.freelance, rupees(18000, 85000), pick(["Consulting invoice", "Design project", "Workshop fee"]));
  }

  // One-off moments that move the graphs.
  earn(on(3, 27, 9), A.hdfc, I.bonus, 540000, "Annual performance bonus");
  spend(on(3, 14, 11), A.hdfc, C.tax, 118000, "Advance tax", {});
  spend(on(6, 28, 11), A.hdfc, C.tax, 46500, "Income tax balance");
  spend(on(1, 11, 11), A.hdfc, C.insurance, 32400, "HDFC Life term plan");
  spend(on(7, 9, 11), A.regalia, C.insurance, 41800, "Star Health family floater");
  spend(on(9, 16, 11), A.axis, C.insurance, 14200, "Car insurance renewal");
  spend(on(4, 9, 13), A.regalia, C.travel, 84500, "Kerala trip: flights and stay");
  spend(on(4, 22, 13), A.regalia, C.travel, 21300, "Kerala trip: houseboat");
  spend(on(9, 3, 13), A.regalia, C.travel, 68900, "Goa long weekend");
  spend(on(5, 7, 11), A.icici, C.education, 92000, "School fees, term 1");
  spend(on(10, 7, 11), A.icici, C.education, 92000, "School fees, term 2");
  spend(on(8, 18, 11), A.sbi, C.health, 138000, "Manipal Hospital: surgery");
  earn(on(9, 12, 11), A.sbi, I.refund, 104000, "Health insurance claim");
  spend(on(2, 19, 11), A.icici, C.home, 47500, "Kitchen repair");
  spend(on(10, 5, 17), A.regalia, C.gifts, 28600, "Diwali gifts");
  spend(on(10, 6, 17), A.cash, C.gifts, 6500, "Diwali sweets and bonus to staff");
  spend(on(6, 14, 17), A.cashback, C.gifts, 11800, "Wedding gift");
  earn(on(7, 21, 12), A.cashback, I.refund, 3499, "Myntra return");
  earn(on(5, 20, 12), A.icici, null, 1650000, "Sale of plot, Mysuru");

  // Portfolio changes through the year.
  buy(on(1, 13), "LT.NS", 40, A.zerodha);
  move(on(3, 28, 10), A.hdfc, A.zerodha, 300000, "Bonus to Zerodha");
  buy(on(3, 30), "BHARTIARTL.NS", 120, A.zerodha);
  buy(on(4, 16), "NVDA", 5, A.zerodha);
  move(on(5, 21, 10), A.icici, A.zerodha, 800000, "Plot money to Zerodha");
  buy(on(5, 22), "NVDA", 22, A.zerodha);
  buy(on(5, 25), "HDFCBANK.NS", 250, A.zerodha);
  buy(on(6, 9), "LT.NS", 45, A.zerodha);
  sell(on(6, 24), "ITC.NS", 400);
  buy(on(7, 6), "RELIANCE.NS", 90, A.zerodha);
  sell(on(8, 17), "INFY.NS", 80);
  buy(on(9, 8), "AAPL", 6, A.zerodha);
  buy(on(10, 19), "TCS.NS", 25, A.zerodha);
  buy(on(11, 11), "NIFTYBEES.NS", 250, A.zerodha);
  buy(on(2, 24), "120503", 1200, A.icici);
  buy(on(5, 28), "SILVER", 700, A.icici);
  buy(on(10, 6), "GOLD", 12, A.icici);
  deposit(on(1, 18), "HDFC Bank FD", 250000, A.hdfc, 7.1, "QUARTERLY", addMonths(NOW, 14));
  deposit(on(5, 23), "Axis Bank FD", 400000, A.icici, 7.25, "ON_MATURITY", addMonths(NOW, 1));
  bond(on(3, 29), "NHAI Tax-Free Bond 2033", 150000, A.hdfc, 7.35, "YEARLY", null, addMonths(NOW, 78));
  bond(on(5, 24), "Muthoot Finance NCD", 200000, A.icici, 9.1, "MONTHLY", 20, addMonths(NOW, 22));
  dividend(on(6, 18), "RELIANCE.NS", 1920);
  dividend(on(6, 26), "HDFCBANK.NS", 9900);
  dividend(on(7, 22), "TCS.NS", 3300);
  dividend(on(10, 28), "INFY.NS", 2300);

  // Lending and borrowing (the service stamps "now", so the date is set afterwards).
  const dues: Record<string, string> = {};
  const due = (at: Date, input: Omit<Parameters<typeof createDue>[0], "createTransaction">) =>
    plan(at, async () => {
      const { due: d, transactionId } = await createDue({ ...input, createTransaction: true });
      dues[input.personName] = d.id;
      await prisma.due.update({ where: { id: d.id }, data: { createdAt: at } });
      await prisma.transaction.update({ where: { id: transactionId! }, data: { occurredAt: at } });
    });
  const settle = (at: Date, person: string, amount: number) =>
    plan(at, async () => {
      const done = await settleDue(dues[person], amount.toFixed(2));
      await prisma.transaction.update({ where: { id: done!.transactionId }, data: { occurredAt: at } });
    });
  due(on(6, 11), { type: "RECEIVABLE", personName: "Rohan Mehta", amount: "45000", description: "Bike down payment", dueDate: addDays(NOW, 18), accountId: A.hdfc });
  settle(on(9, 14), "Rohan Mehta", 20000);
  due(on(9, 21), { type: "RECEIVABLE", personName: "Priya Nair", amount: "8500", description: "Concert tickets", dueDate: addDays(NOW, 6), accountId: A.icici });
  due(on(10, 13), { type: "PAYABLE", personName: "Arjun Rao", amount: "30000", description: "Shared villa booking", dueDate: addDays(NOW, 25), accountId: A.icici });
  due(on(3, 9), { type: "RECEIVABLE", personName: "Kavya Iyer", amount: "12000", description: "Course fee", accountId: A.hdfc });
  settle(on(5, 2), "Kavya Iyer", 12000);

  /* ── Run it ── */

  events.sort((a, b) => a.at.getTime() - b.at.getTime());
  let next = 0;
  for (let day = START; day <= NOW; day = addDays(day, 1)) {
    const end = new Date(Math.min(new Date(day.getFullYear(), day.getMonth(), day.getDate(), 23, 59).getTime(), NOW.getTime()));
    while (next < events.length && events[next].at <= end) {
      try {
        await events[next].run();
      } catch (e) {
        throw new Error(`${key(events[next].at)}: ${(e as Error).message}`);
      }
      next += 1;
    }
    await materializeDueRecurring(end);
    // Approve interest as the dashboard's review cards would, leaving the latest for the user.
    if (day.getDate() === 3 && end < addMonths(NOW, -1)) {
      for (const r of await pendingSavingsInterestReviews(end)) await approveSavingsInterest(r);
      for (const r of await pendingBondInterestReviews(end)) await approveBondInterest(r);
    }
  }
  // SIPs keep running from their next date.
  for (const [code, day, amount] of [["122639", 5, 25000], ["118989", 15, 12000]] as const) {
    const h = await prisma.holding.findFirstOrThrow({ where: { symbol: code, archived: false } });
    const first = new Date(NOW.getFullYear(), NOW.getMonth() + (NOW.getDate() >= day ? 1 : 0), day, 12);
    await createRecurringRule({ name: `SIP: ${h.name.replace(" - Direct Growth", "")}`, type: "EXPENSE", amount: String(amount), frequency: "MONTHLY", interval: 1, startDate: first, accountId: A.icici, holdingId: h.id });
  }

  /* ── Vault files ── */

  const holdingId = async (name: string) => (await prisma.holding.findFirstOrThrow({ where: { name } })).id;
  const files: Array<{ title: string; type: "FD_RECEIPT" | "INSURANCE" | "LOAN_STATEMENT" | "TAX"; name: string; lines: string[]; link?: object; at: Date }> = [
    { title: "SBI FD receipt", type: "FD_RECEIPT", name: "sbi-fd-receipt.pdf", lines: ["Principal: Rs 6,00,000", "Rate: 6.80% p.a., paid on maturity"], link: { holdingId: await holdingId("SBI Fixed Deposit") }, at: on(0, 4) },
    { title: "HDFC Bank FD receipt", type: "FD_RECEIPT", name: "hdfc-fd-receipt.pdf", lines: ["Principal: Rs 2,50,000", "Rate: 7.10% p.a., quarterly payout"], link: { holdingId: await holdingId("HDFC Bank FD") }, at: on(1, 18) },
    { title: "Home loan statement", type: "LOAN_STATEMENT", name: "sbi-home-loan-statement.pdf", lines: ["Sanctioned: Rs 45,00,000", "EMI: Rs 41,500"], link: { accountId: A.home }, at: on(4, 6) },
    { title: "Star Health policy", type: "INSURANCE", name: "star-health-policy.pdf", lines: ["Family floater", "Sum insured: Rs 15,00,000"], at: on(7, 9) },
    { title: "Income tax return", type: "TAX", name: "itr-acknowledgement.pdf", lines: ["Return filed and verified"], at: on(6, 29) },
  ];
  for (const f of files) {
    const bytes = pdf(f.title, ["Sample document for the Finarc demo", ...f.lines]);
    await prisma.vaultDocument.create({ data: { title: f.title, type: f.type, originalFilename: f.name, mimeType: "application/pdf", byteSize: bytes.length, createdAt: f.at, ...f.link, ...encryptVaultFile(bytes) } });
  }

  /* ── Daily portfolio history from the trades and that day's prices ── */

  const holdings = await prisma.holding.findMany({ include: { trades: { orderBy: { occurredAt: "asc" } } } });
  const snapshots = [];
  for (let day = START; key(day) < key(NOW); day = addDays(day, 1)) {
    const end = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 23, 59);
    let invested = new Decimal(0);
    let value = new Decimal(0);
    for (const h of holdings) {
      const trades = h.trades.filter((t) => t.occurredAt <= end);
      const buys = trades.filter((t) => t.action === "BUY" || t.action === "SIP_BUY");
      if (!buys.length) continue;
      const bought = buys.reduce((s, t) => s.plus(t.units.toString()), new Decimal(0));
      const cost = buys.reduce((s, t) => s.plus(t.amount.toString()), new Decimal(0));
      const sold = trades.filter((t) => t.action === "SELL").reduce((s, t) => s.plus(t.units.toString()), new Decimal(0));
      const held = cost.mul(bought.minus(sold)).div(bought);
      invested = invested.plus(held);
      const market = NAMES[h.symbol] ? bought.minus(sold).mul(price(h.symbol, day)) : held;
      value = value.plus(currentHoldingValue({ ...h, trades, principalAmount: h.type === "BOND" || h.type === "FIXED_DEPOSIT" ? held : null } as never, market, end));
    }
    snapshots.push({ snapshotDate: new Date(`${key(day)}T00:00:00.000Z`), invested: invested.toFixed(2), currentValue: value.toFixed(2) });
  }
  await prisma.portfolioSnapshot.createMany({ data: snapshots });
  for (const h of holdings) {
    if (NAMES[h.symbol]) await prisma.holding.update({ where: { id: h.id }, data: { currentPrice: price(h.symbol, NOW).toFixed(4), lastPriceUpdate: NOW } });
  }

  const summary = await getPortfolioSummary();
  const { computeAllBalances } = await import("@/lib/finance/balances");
  const inr = (v: number | string) => `₹${Number(v).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
  for (const { account: a, balance } of await computeAllBalances()) console.log(`${a.name.padEnd(22)} ${inr(balance.toString())}`);
  console.log(`Portfolio ${inr(summary.totalCurrentValue)} (invested ${inr(summary.totalInvested)}), ${summary.holdings.length} holdings`);
  const low = snapshots.reduce((a, b) => (Number(b.currentValue) < Number(a.currentValue) ? b : a));
  const high = snapshots.reduce((a, b) => (Number(b.currentValue) > Number(a.currentValue) ? b : a));
  console.log(`Range ${inr(low.currentValue)} on ${key(low.snapshotDate)} to ${inr(high.currentValue)} on ${key(high.snapshotDate)}`);
  console.log(`${await prisma.transaction.count()} transactions, ${await prisma.budget.count()} budgets, ${await prisma.recurringRule.count()} rules`);
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

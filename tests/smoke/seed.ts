/**
 * Fake data for the smoke test. Runs ONLY against a database whose name ends in
 * "_smoke" (e.g. finarc_smoke) and refuses anything else, so real data is safe.
 *
 *   DATABASE_URL=postgresql://…/finarc_smoke?schema=public npx tsx --tsconfig tsconfig.json tests/smoke/seed.ts
 *
 * The smoke database's app PIN is SMOKE_PIN below (a throwaway test value).
 */
export const SMOKE_PIN = "135790";

const url = process.env.DATABASE_URL ?? "";
if (!/\/[A-Za-z0-9_]+_smoke(\?|$)/.test(url)) {
  console.error("Refusing to seed: DATABASE_URL must point at a *_smoke database.");
  process.exit(1);
}

async function main() {
  const { prisma } = await import("@/lib/prisma");
  const { createTransaction } = await import("@/lib/services/transactions");
  const { buyInvestment } = await import("@/lib/services/investments");
  const { createRecurringRule } = await import("@/lib/services/recurring");

  if ((await prisma.account.count()) > 0) {
    console.log("Smoke database already has data; drop and re-push it to reseed.");
    return;
  }

  const at = (y: number, m: number, d: number, h = 11) => new Date(Date.UTC(y, m - 1, d, h - 5, 30)); // IST hour h

  // Categories: the app's defaults plus the catch-all.
  const cat = async (name: string, kind: "INCOME" | "EXPENSE", color: string) =>
    (await prisma.category.create({ data: { name, kind, color } })).id;
  const C = {
    food: await cat("Food", "EXPENSE", "#f97316"),
    shopping: await cat("Shopping", "EXPENSE", "#a855f7"),
    utilities: await cat("Utilities", "EXPENSE", "#06b6d4"),
    rent: await cat("Rent", "EXPENSE", "#64748b"),
    transport: await cat("Transport", "EXPENSE", "#6366f1"),
    health: await cat("Health", "EXPENSE", "#ef4444"),
    subs: await cat("Subscriptions", "EXPENSE", "#facc15"),
    misc: await cat("Miscellaneous", "EXPENSE", "#94a3b8"),
    salary: await cat("Salary", "INCOME", "#22c55e"),
    freelance: await cat("Freelance", "INCOME", "#0ea5e9"),
    refund: await cat("Refund", "INCOME", "#94a3b8"),
  };

  const acct = (data: Parameters<typeof prisma.account.create>[0]["data"]) => prisma.account.create({ data });
  const savings = await acct({
    name: "Smoke Savings",
    type: "SAVINGS",
    currency: "INR",
    openingBalance: "150000",
    createdAt: at(2025, 12, 20),
  });
  const cash = await acct({
    name: "Smoke Cash",
    type: "CASH",
    currency: "INR",
    openingBalance: "5000",
    createdAt: at(2025, 12, 20),
  });
  const card = await acct({
    name: "Smoke Card",
    type: "CREDIT",
    currency: "INR",
    openingBalance: "0",
    creditLimit: "100000",
    statementDay: 10,
    dueDay: 25,
    createdAt: at(2025, 12, 20),
  });
  const lite = await acct({
    name: "Smoke Card Lite",
    type: "CREDIT",
    currency: "INR",
    openingBalance: "0",
    creditLimit: "40000",
    createdAt: at(2026, 10, 1),
  });
  const loan = await acct({
    name: "Smoke Home Loan",
    type: "LOAN",
    currency: "INR",
    openingBalance: "500000",
    loanPrincipal: "500000",
    createdAt: at(2025, 12, 20),
  });

  const add = (input: Parameters<typeof createTransaction>[0]) => createTransaction(input);
  let cardOwed = 0;
  const cardSpend = async (amount: number, when: Date, categoryId: string, description: string) => {
    cardOwed += amount;
    await add({
      type: "EXPENSE",
      amount: amount.toFixed(2),
      occurredAt: when,
      accountId: card.id,
      categoryId,
      description,
    });
  };

  for (let m = 1; m <= 12; m += 1) {
    const last = m === 12 ? 11 : 28; // today is Dec 11
    const on = (d: number) => d <= last;
    if (on(1))
      await add({
        type: "INCOME",
        amount: "85000",
        occurredAt: at(2026, m, 1),
        accountId: savings.id,
        categoryId: C.salary,
        description: "Salary",
      });
    if (on(2))
      await add({
        type: "TRANSFER",
        amount: "3000",
        occurredAt: at(2026, m, 2),
        fromAccountId: savings.id,
        toAccountId: cash.id,
        description: "ATM",
      });
    if (on(3)) await cardSpend(800 + m * 55, at(2026, m, 3), C.food, "Groceries");
    if (on(5))
      await add({
        type: "EXPENSE",
        amount: "20000",
        occurredAt: at(2026, m, 5),
        accountId: savings.id,
        categoryId: C.rent,
        description: "Rent",
      });
    if (on(6))
      await add({
        type: "EXPENSE",
        amount: "400",
        occurredAt: at(2026, m, 6),
        accountId: cash.id,
        categoryId: C.transport,
        description: "Auto",
      });
    if (on(8))
      await add({
        type: "EXPENSE",
        amount: (2200 + m * 30).toFixed(2),
        occurredAt: at(2026, m, 8),
        accountId: savings.id,
        categoryId: C.utilities,
        description: "Electricity",
      });
    // Statement closes on the 10th: remember what it was, pay it on the 22nd.
    const statement = cardOwed;
    if (on(10))
      await add({
        type: "LOAN_PAYMENT",
        amount: "15000",
        occurredAt: at(2026, m, 10),
        fromAccountId: savings.id,
        toAccountId: loan.id,
        description: "Home loan EMI",
      });
    if (on(12)) await cardSpend(1500 + ((m * 37) % 900), at(2026, m, 12), C.food, "Restaurant");
    if (on(15)) await cardSpend(4000 + ((m * 811) % 5000), at(2026, m, 15), C.shopping, "Online order");
    if (on(20)) await cardSpend(649, at(2026, m, 20), C.subs, "Streaming");
    if (on(22) && statement > 0) {
      const pay = m === 9 ? Math.round(statement / 2) : statement; // September: paid only half
      cardOwed -= pay;
      await add({
        type: "CREDIT_PAYMENT",
        amount: pay.toFixed(2),
        occurredAt: at(2026, m, 22),
        fromAccountId: savings.id,
        toAccountId: card.id,
        description: "Card bill",
      });
    }
  }

  // Odds and ends that exercise the rules.
  await add({
    type: "INCOME",
    amount: "12000",
    occurredAt: at(2026, 3, 18),
    accountId: savings.id,
    categoryId: C.freelance,
    description: "Logo design",
  });
  await add({
    type: "INCOME",
    amount: "18000",
    occurredAt: at(2026, 8, 14),
    accountId: savings.id,
    categoryId: C.freelance,
    description: "Website",
  });
  await add({
    type: "INCOME",
    amount: "1200",
    occurredAt: at(2026, 6, 16),
    accountId: card.id,
    categoryId: C.refund,
    description: "Returned shoes",
  }); // card refund: not income
  cardOwed -= 1200;
  await add({
    type: "EXPENSE",
    amount: "350",
    occurredAt: at(2026, 12, 9),
    accountId: cash.id,
    description: "No category given",
  }); // → Miscellaneous
  await add({
    type: "EXPENSE",
    amount: "5200",
    occurredAt: at(2026, 11, 18),
    accountId: lite.id,
    categoryId: C.shopping,
    description: "Headphones",
  });
  await add({
    type: "EXPENSE",
    amount: "2100",
    occurredAt: at(2026, 12, 4),
    accountId: lite.id,
    categoryId: C.health,
    description: "Pharmacy",
  });

  // Investments: a fund bought in March with SIPs from June, and a stock in July.
  await buyInvestment({
    type: "MUTUAL_FUND",
    symbol: "SMOKEIDX",
    name: "Smoke Index Fund",
    units: 100,
    pricePerUnit: 100,
    occurredAt: at(2026, 3, 2),
    accountId: savings.id,
    applyCharges: false,
  });
  for (let m = 6; m <= 12; m += 1) {
    await buyInvestment({
      type: "MUTUAL_FUND",
      symbol: "SMOKEIDX",
      name: "Smoke Index Fund",
      units: 50,
      pricePerUnit: 100 + (m - 5) * 2,
      occurredAt: at(2026, m, 7),
      accountId: savings.id,
      applyCharges: false,
    });
  }
  await buyInvestment({
    type: "STOCK",
    symbol: "SMOKECO",
    name: "Smoke Co",
    units: 10,
    pricePerUnit: 2500,
    occurredAt: at(2026, 7, 21),
    accountId: savings.id,
    applyCharges: false,
  });
  await prisma.holding.updateMany({
    where: { symbol: "SMOKEIDX" },
    data: { currentPrice: "118", lastPriceUpdate: at(2026, 12, 11) },
  });
  await prisma.holding.updateMany({
    where: { symbol: "SMOKECO" },
    data: { currentPrice: "2710", lastPriceUpdate: at(2026, 12, 11) },
  });
  for (const [date, invested, value] of [
    ["2026-09-30", 72540, 75100],
    ["2026-10-31", 77940, 81800],
    ["2026-11-28", 83440, 88900],
    ["2026-12-10", 89040, 95300],
  ] as const) {
    await prisma.portfolioSnapshot.create({
      data: { snapshotDate: new Date(`${date}T00:00:00Z`), invested: String(invested), currentValue: String(value) },
    });
  }

  // Recurring rules, all starting after today so nothing is recorded twice.
  const rule = (input: Parameters<typeof createRecurringRule>[0]) => createRecurringRule(input);
  await rule({
    name: "Smoke Gym",
    type: "EXPENSE",
    amount: "1500",
    frequency: "MONTHLY",
    interval: 1,
    startDate: at(2026, 12, 15),
    accountId: savings.id,
    categoryId: C.health,
  });
  await rule({
    name: "Smoke Streaming",
    type: "EXPENSE",
    amount: "649",
    frequency: "MONTHLY",
    interval: 1,
    startDate: at(2026, 12, 20),
    accountId: card.id,
    categoryId: C.subs,
  });
  await rule({
    name: "Smoke Rent",
    type: "EXPENSE",
    amount: "20000",
    frequency: "MONTHLY",
    interval: 1,
    startDate: at(2027, 1, 5),
    accountId: savings.id,
    categoryId: C.rent,
  });
  await rule({
    name: "Smoke Salary",
    type: "INCOME",
    amount: "85000",
    frequency: "MONTHLY",
    interval: 1,
    startDate: at(2027, 1, 1),
    accountId: savings.id,
    categoryId: C.salary,
  });
  await rule({
    name: "Smoke Card autopay",
    type: "CREDIT_PAYMENT",
    frequency: "MONTHLY",
    interval: 1,
    startDate: at(2026, 12, 24),
    accountId: savings.id,
    toAccountId: card.id,
  });

  await prisma.budget.create({
    data: { name: "Food", categoryId: C.food, amount: "6000", period: "MONTHLY", startDate: at(2026, 1, 1) },
  });
  await prisma.budget.create({
    data: { name: "Shopping", categoryId: C.shopping, amount: "8000", period: "MONTHLY", startDate: at(2026, 1, 1) },
  });

  for (const [key, value] of [
    ["pin", SMOKE_PIN],
    ["currency", "INR"],
    ["defaultAccountId", savings.id],
  ]) {
    await prisma.appSetting.upsert({ where: { key }, update: { value }, create: { key, value } });
  }

  console.log("Seeded smoke data. Card owed now:", cardOwed);
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

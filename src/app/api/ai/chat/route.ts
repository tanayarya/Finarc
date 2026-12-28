import { NextRequest } from "next/server";
import { ok, fail, handleError } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { totalsForRange } from "@/lib/finance/analytics";
import { computeAllBalances } from "@/lib/finance/balances";
import { rangeForKind } from "@/lib/finance/dates";
import { CARD_RULE, readReply } from "@/lib/ai-cards";
import { cloudChat, cloudModel, getAISettings, PROVIDER_NAME } from "@/lib/services/ai";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const { message } = await req.json();
    if (!message || typeof message !== "string") return fail("Message required", 400);

    const settings = await getAISettings();
    const cloud = settings.provider === "ollama" ? null : cloudModel(settings);
    if (settings.provider !== "ollama" && !cloud) {
      return fail(`${PROVIDER_NAME[settings.provider]} API key not configured. Go to Settings → AI.`, 400);
    }

    // Build financial context
    const context = await buildContext(settings.shareDetails);

    const systemPrompt = `You are Finarc AI, a personal finance assistant. Rules:\n- Keep responses SHORT (max 4-5 lines)\n- Use plain text only, no markdown, no **, no #, no bullet points\n- Give direct numbers and facts\n- Don't explain what you can't do, just answer what you can\n- Format amounts clearly with currency\n- Never say "based on the data provided" or similar filler\n- Be direct and precise like a financial dashboard\n- Start with one short sentence that answers the question\n- When you list several items, put each on its own line as Name: amount\n${CARD_RULE}\n\nUser's financial data:\n${context}`;

    const reply = cloud
      ? await cloudChat(
          cloud,
          [
            { role: "system", content: systemPrompt },
            { role: "user", content: message },
          ],
          { maxTokens: 340, temperature: 0.7 },
        )
      : await callOllama(settings.ollamaUrl, settings.models.ollama, systemPrompt, message);

    return ok(readReply(reply || "No response", message));
  } catch (e) {
    return handleError(e);
  }
}

async function buildContext(shareDetails: boolean): Promise<string> {
  const accounts = await computeAllBalances();
  const budgets = await prisma.budget.findMany({ where: { archived: false }, include: { category: true } });
  const holdings = await prisma.holding.findMany({ where: { archived: false } });

  const currency = await prisma.appSetting.findUnique({ where: { key: "currency" } });

  let ctx = currency?.value ? `CURRENCY: ${currency.value}\n` : "";

  // Account summaries
  ctx += "ACCOUNTS:\n";
  for (const { account: a, balance } of accounts) {
    ctx += `- ${a.name} (${a.type}): ${a.type === "CREDIT" || a.type === "LOAN" ? "Owed" : "Balance"} ${balance.toFixed(2)}\n`;
  }

  // Budget summaries
  ctx += "\nBUDGETS:\n";
  for (const b of budgets) {
    ctx += `- ${b.name}: ${b.amount} ${b.period} for ${b.category.name}\n`;
  }

  // Investment summaries
  ctx += "\nINVESTMENTS:\n";
  for (const h of holdings) {
    const units = Number(h.units);
    const price = Number(h.currentPrice ?? h.avgBuyPrice);
    ctx += `- ${h.name} (${h.type}): ${units} units, current value ~${(units * price).toFixed(0)}\n`;
  }

  if (shareDetails) {
    // Include recent transactions
    const recentTxns = await prisma.transaction.findMany({
      orderBy: { occurredAt: "desc" },
      take: 50,
      include: { category: true, account: true, trade: { include: { holding: true } } },
    });
    ctx += "\nRECENT TRANSACTIONS (last 50):\n";
    for (const t of recentTxns) {
      ctx += `- ${t.occurredAt.toISOString().slice(0, 10)} ${aiTransactionTypeLabel(t)} ${t.amount} ${t.description ?? ""} [${t.category?.name ?? t.trade?.holding?.name ?? ""}] [${t.account?.name ?? ""}]\n`;
    }
  } else {
    // Only aggregates
    // Same totals as the dashboard (skips investment flows and money lent or borrowed).
    const month = await totalsForRange(rangeForKind("MONTH"));
    const income = month.income.toNumber(), expense = month.expense.toNumber();
    ctx += `\nTHIS MONTH SUMMARY: Income=${income.toFixed(0)}, Expenses=${expense.toFixed(0)}, Net=${(income - expense).toFixed(0)}\n`;
  }

  return ctx;
}

function aiTransactionTypeLabel(tx: { type: string; trade?: { action: string; holding: { type: string; assetClass: string } } | null }) {
  if (tx.trade) {
    if (tx.trade.holding.type === "PROVIDENT_FUND") return "INVESTMENT_PF";
    if (tx.trade.holding.assetClass === "RECURRING_DEPOSIT") return "INVESTMENT_RD";
    if (tx.trade.action === "DIVIDEND" || tx.trade.action === "INTEREST") return "INVESTMENT_INCOME";
    if (tx.trade.action === "SELL" || tx.trade.action === "MATURITY") return "INVESTMENT_REDEMPTION";
    return "INVESTMENT_BUY";
  }
  return tx.type;
}

async function callOllama(baseUrl: string, model: string, systemPrompt: string, userMessage: string): Promise<string> {
  const res = await fetch(`${baseUrl}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userMessage },
      ],
      stream: false,
    }),
  });
  if (!res.ok) throw new Error("Ollama not reachable. Is it running?");
  const data = await res.json();
  return data.message?.content ?? "No response";
}

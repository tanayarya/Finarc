"use client";

import * as React from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import { useAccounts, type AccountWithBalance } from "@/hooks/use-data";
import { Masked, PrivacyProvider, useMoney } from "@/components/kit/money";

/** Back to front. The front one flips with the sidebar so it never blends into it. */
const LOOKS = [
  { background: "hsl(229 100% 88%)", color: "hsl(229 60% 26%)" },
  { background: "hsl(229 91% 61%)", color: "#fff" },
  { background: "hsl(var(--wallet-front))", color: "#fff" },
];
const STRIP = 32;

/** The accounts money moves through: your main savings, your main card, then whichever is next biggest. */
export function walletCards(accounts: AccountWithBalance[]) {
  const spendable = accounts
    .filter((a) => !a.archived && (a.type === "SAVINGS" || a.type === "CASH" || a.type === "CREDIT"))
    .sort((a, b) => Number(b.balance) - Number(a.balance));
  const first = spendable.find((a) => a.type === "SAVINGS");
  const card = spendable.find((a) => a.type === "CREDIT");
  const lead = [first, card].filter((a): a is AccountWithBalance => Boolean(a));
  const rest = spendable.filter((a) => !lead.includes(a));
  return [...lead, ...rest].slice(0, 3);
}

/** A small wallet at the foot of the open sidebar. Tall windows only, so the menu never has to shrink for it. */
export function SidebarWallet() {
  return (
    <PrivacyProvider>
      <Wallet />
    </PrivacyProvider>
  );
}

function Wallet() {
  const { data: accounts } = useAccounts();
  const money = useMoney();
  const reduce = useReducedMotion();
  const cards = React.useMemo(() => walletCards(accounts ?? []), [accounts]);
  if (cards.length === 0) return null;

  const total = (accounts ?? [])
    .filter((a) => !a.archived && (a.type === "SAVINGS" || a.type === "CASH"))
    .reduce((sum, a) => sum + Number(a.balance), 0);
  const looks = LOOKS.slice(LOOKS.length - cards.length);

  return (
    <motion.section
      aria-label="Wallet"
      initial={reduce ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 260, damping: 28, delay: 0.12 }}
      className="relative mx-5 mb-2 hidden w-[212px] shrink-0 [@media(min-height:786px)]:block"
      style={{ height: cards.length * STRIP + 50 }}
    >
      {cards.map((account, i) => {
        const inset = (cards.length - i) * 5;
        const balance = Number(account.balance);
        const owed = account.type === "CREDIT";
        return (
          <Link
            key={account.id}
            href={`/accounts/${account.id}`}
            className="absolute flex h-[72px] items-start justify-between gap-2 rounded-[14px] px-3 pt-2 text-xs font-medium shadow-[inset_0_1px_0_rgb(255_255_255/0.18),0_-1px_6px_rgb(0_0_0/0.14)] outline-none transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-1.5 focus-visible:-translate-y-1.5 focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
            style={{ top: i * STRIP, left: inset, right: inset, ...looks[i] }}
          >
            <span className="min-w-0 truncate">{account.name}</span>
            <span className="tabular shrink-0 opacity-85">
              <Masked>{money.compact(owed ? -balance : balance)}</Masked>
            </span>
          </Link>
        );
      })}

      <Link
        href="/accounts"
        className="absolute inset-x-0 bottom-0 block h-[50px] rounded-[18px] outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <svg
          aria-hidden
          viewBox="0 0 212 50"
          className="absolute inset-0 h-full w-full drop-shadow-[0_-2px_5px_rgb(0_0_0/0.16)]"
        >
          <path
            d="M0.5 16Q0.5 0.5 16 0.5H70C80 0.5 81 9.5 91 9.5H121C131 9.5 132 0.5 142 0.5H196Q211.5 0.5 211.5 16V32Q211.5 49.5 194 49.5H18Q0.5 49.5 0.5 32Z"
            fill="hsl(var(--card))"
            stroke="hsl(var(--border))"
          />
        </svg>
        <span className="relative flex h-full items-end justify-between gap-2 px-3.5 pb-2.5 text-[13px]">
          <span className="text-muted-foreground">Cash and savings</span>
          <span className="tabular font-semibold">
            <Masked>{money.compact(total)}</Masked>
          </span>
        </span>
      </Link>
    </motion.section>
  );
}

"use client";

import * as React from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowUp, CalendarClock, PieChart, RotateCcw, Settings, Target, Wallet, X } from "lucide-react";
import { Masked, PrivacyProvider, useMoney } from "@/components/kit/money";
import { IconChip, type Tint } from "@/components/kit/widget";
import { useDashboard, type DashboardData } from "@/hooks/use-data";
import { cardsForQuestion, shapeReply, splitAmounts, type AICard } from "@/lib/ai-cards";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import { AnswerCard } from "./answer-cards";
import { Robot, type Mood } from "./robot";

interface Turn {
  id: number;
  question: string;
  status: "loading" | "done" | "error";
  reply: string;
  cards: AICard[];
}

const FOLLOW_UPS: Array<{ card: AICard; text: string }> = [
  { card: "spending", text: "Where did my money go?" },
  { card: "budgets", text: "Which budgets are tight?" },
  { card: "upcoming", text: "What's due next?" },
  { card: "cashflow", text: "How is this month going?" },
  { card: "cards", text: "How much do I owe on cards?" },
  { card: "investments", text: "How are my investments doing?" },
  { card: "networth", text: "What am I worth?" },
];

/** The assistant: a robot in the corner that opens a full screen on phones and a side panel on desktop. */
export function Assistant() {
  const [open, setOpen] = React.useState(false);
  const [turns, setTurns] = React.useState<Turn[]>([]);
  const nextId = React.useRef(1);
  const openerRef = React.useRef<HTMLButtonElement>(null);
  const loading = turns.some((t) => t.status === "loading");

  const ask = async (text: string) => {
    const question = text.trim();
    if (!question || loading) return;
    haptic("tap");
    const id = nextId.current++;
    const finish = (patch: Partial<Turn>) =>
      setTurns((all) => all.map((turn) => (turn.id === id ? { ...turn, ...patch } : turn)));
    setTurns((all) => [...all, { id, question, status: "loading", reply: "", cards: [] }]);

    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: question }),
      });
      const json = await res.json();
      if (res.ok) finish({ status: "done", reply: json.data.reply, cards: json.data.cards ?? [] });
      else
        finish({
          status: "error",
          reply: json.error?.message ?? "Something went wrong",
          cards: cardsForQuestion(question),
        });
    } catch {
      finish({
        status: "error",
        reply: "Couldn't reach the AI. Check your connection or AI settings.",
        cards: cardsForQuestion(question),
      });
    }
  };

  const close = React.useCallback(() => {
    setOpen(false);
    requestAnimationFrame(() => openerRef.current?.focus({ preventScroll: true }));
  }, []);

  return (
    <PrivacyProvider>
      {open ? null : (
        <button
          ref={openerRef}
          type="button"
          onClick={() => {
            haptic("tap");
            setOpen(true);
          }}
          aria-label="Open AI chat"
          className="safe-area-fab group fixed right-4 z-40 rounded-[22px] outline-none transition-transform duration-200 hover:-translate-y-0.5 active:scale-90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background md:bottom-8 md:right-8"
        >
          <Robot
            follow
            className="h-[52px] w-[52px] drop-shadow-[0_6px_14px_rgb(0_0_0/0.22)] md:h-[60px] md:w-[60px]"
          />
          <span
            aria-hidden
            className="pointer-events-none absolute right-full top-1/2 mr-3 hidden -translate-y-1/3 translate-x-1 whitespace-nowrap rounded-full bg-foreground px-3.5 py-2 text-[13px] font-medium text-background opacity-0 transition-[opacity,transform] duration-200 group-hover:translate-x-0 group-hover:opacity-100 md:block"
          >
            Ask Finarc
          </span>
        </button>
      )}
      <AnimatePresence>
        {open ? (
          <AssistantPanel
            key="panel"
            turns={turns}
            loading={loading}
            onAsk={ask}
            onClear={() => setTurns([])}
            onClose={close}
          />
        ) : null}
      </AnimatePresence>
    </PrivacyProvider>
  );
}

function useIsPhone() {
  const [phone, setPhone] = React.useState(() => window.matchMedia("(max-width: 767px)").matches);
  React.useEffect(() => {
    const query = window.matchMedia("(max-width: 767px)");
    const update = () => setPhone(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return phone;
}

/** The part of the screen the on-screen keyboard leaves free, so the input stays above it. */
function useVisibleArea(on: boolean) {
  const [area, setArea] = React.useState<{ height: number; top: number } | null>(null);
  React.useEffect(() => {
    const view = window.visualViewport;
    if (!on || !view) return setArea(null);
    const update = () => setArea({ height: view.height, top: view.offsetTop });
    update();
    view.addEventListener("resize", update);
    view.addEventListener("scroll", update);
    return () => {
      view.removeEventListener("resize", update);
      view.removeEventListener("scroll", update);
    };
  }, [on]);
  return area;
}

function AssistantPanel({
  turns,
  loading,
  onAsk,
  onClear,
  onClose,
}: {
  turns: Turn[];
  loading: boolean;
  onAsk: (text: string) => void;
  onClear: () => void;
  onClose: () => void;
}) {
  const reduce = useReducedMotion();
  const phone = useIsPhone();
  const area = useVisibleArea(phone);
  const { data } = useDashboard("kind=MONTH");
  const [input, setInput] = React.useState("");
  const inputRef = React.useRef<HTMLTextAreaElement>(null);
  const lastRef = React.useRef<HTMLElement>(null);
  const last = turns[turns.length - 1];
  const mood: Mood = loading ? "thinking" : last?.status === "done" ? "happy" : "idle";

  // Desktop types straight away; on phones the keyboard would cover the suggestions.
  React.useEffect(() => {
    if (window.matchMedia("(pointer: fine)").matches) inputRef.current?.focus();
  }, []);

  // A new question moves to the top, with its answer unfolding below it.
  React.useEffect(() => {
    lastRef.current?.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
  }, [last?.id, reduce]);

  // The input grows with the text, up to five lines.
  React.useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
  }, [input]);

  const send = (text: string) => {
    if (!text.trim() || loading) return;
    onAsk(text);
    setInput("");
  };

  const offscreen = phone ? { y: "100%" } : { x: 40, opacity: 0 };
  return (
    <motion.aside
      role={phone ? "dialog" : "complementary"}
      aria-modal={phone || undefined}
      aria-label="Finarc AI"
      initial={reduce ? { opacity: 0 } : offscreen}
      animate={phone ? { y: 0, opacity: 1 } : { x: 0, opacity: 1 }}
      exit={reduce ? { opacity: 0 } : offscreen}
      transition={{ type: "spring", stiffness: 340, damping: 36 }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onClose();
        }
      }}
      style={phone && area ? { height: area.height, top: area.top } : undefined}
      className="fixed inset-x-0 top-0 z-50 flex h-dvh flex-col overflow-hidden bg-background md:inset-x-auto md:bottom-6 md:right-6 md:top-[76px] md:h-auto md:w-[430px] md:rounded-[28px] md:bg-card md:shadow-float md:ring-1 md:ring-border"
    >
      <header className="flex shrink-0 items-center gap-3 px-4 pb-2 pt-[calc(0.75rem+env(safe-area-inset-top))] md:px-5 md:pt-4">
        {turns.length > 0 ? <Robot size={34} mood={mood} /> : null}
        <h2 className={cn("flex-1 text-[15px] font-semibold tracking-tight", turns.length === 0 && "sr-only")}>
          Finarc AI
        </h2>
        <div className="ml-auto flex gap-1.5">
          {turns.length > 0 ? (
            <HeaderButton label="Clear chat" onClick={onClear}>
              <RotateCcw className="h-4 w-4" />
            </HeaderButton>
          ) : null}
          <HeaderButton label="Close AI chat" onClick={onClose}>
            <X className="h-[18px] w-[18px]" />
          </HeaderButton>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 md:px-5" aria-live="polite">
        {turns.length === 0 ? (
          <Welcome data={data} onAsk={send} />
        ) : (
          turns.map((turn) => (
            <article
              key={turn.id}
              ref={turn === last ? lastRef : undefined}
              className={cn("scroll-mt-1 pb-8 pt-2", turn === last && "min-h-full")}
            >
              <p className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-[20px] rounded-br-md bg-foreground px-4 py-2.5 text-[15px] leading-snug text-background">
                {turn.question}
              </p>
              <div className="mt-6">
                {turn.status === "loading" ? (
                  <Thinking />
                ) : (
                  <Answer turn={turn} data={data} onNavigate={phone ? onClose : () => {}} />
                )}
              </div>
              {turn === last && turn.status !== "loading" ? <FollowUps turns={turns} onAsk={send} /> : null}
            </article>
          ))
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
        className="shrink-0 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-2 md:px-5 md:pb-5"
      >
        <div className="flex items-end gap-2 rounded-[26px] bg-card p-1.5 pl-5 shadow-card ring-1 ring-border transition-shadow focus-within:ring-foreground/30 md:bg-muted/60 md:shadow-none">
          <textarea
            ref={inputRef}
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
              e.preventDefault();
              send(input);
            }}
            aria-label="Ask about your money"
            placeholder="Ask about your money"
            enterKeyHint="send"
            className="no-scrollbar my-2 max-h-[132px] min-h-6 flex-1 resize-none bg-transparent text-base leading-6 outline-none placeholder:text-muted-foreground"
          />
          <button
            type="submit"
            aria-label="Send"
            disabled={loading || !input.trim()}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground outline-none transition-[transform,background-color,color] active:scale-90 focus-visible:ring-2 focus-visible:ring-ring disabled:bg-foreground/[0.08] disabled:text-muted-foreground"
          >
            <ArrowUp className="h-5 w-5" strokeWidth={2.4} />
          </button>
        </div>
      </form>
    </motion.aside>
  );
}

function HeaderButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="grid h-10 w-10 place-items-center rounded-full bg-card text-muted-foreground outline-none transition-[transform,color] hover:text-foreground active:scale-90 focus-visible:ring-2 focus-visible:ring-ring md:h-9 md:w-9 md:bg-muted/70"
    >
      {children}
    </button>
  );
}

/* ── First screen ─────────────────────────────────────────────────────── */

function Welcome({ data, onAsk }: { data?: DashboardData; onAsk: (text: string) => void }) {
  const money = useMoney();
  const tiles = React.useMemo(() => {
    const top = data?.categoryBreakdown.reduce<DashboardData["categoryBreakdown"][number] | null>(
      (best, c) => (!best || c.amount > best.amount ? c : best),
      null,
    );
    const over = data?.budgets.filter((b) => b.status === "OVER_BUDGET").length ?? 0;
    const near = data?.budgets.filter((b) => b.status === "NEAR_LIMIT").length ?? 0;
    const next = data?.upcomingRecurring.find((r) => r.type !== "INCOME");
    const net = Number(data?.summary.net ?? 0);
    const noFlow = Number(data?.summary.income ?? 0) === 0 && Number(data?.summary.expense ?? 0) === 0;
    const list: Array<{ icon: React.ReactNode; tint: Tint; question: string; fact: React.ReactNode }> = [
      {
        icon: <PieChart />,
        tint: "violet",
        question: "Where did my money go?",
        fact: top ? `Mostly ${top.name}` : "No spending yet",
      },
      {
        icon: <Target />,
        tint: over > 0 ? "negative" : near > 0 ? "caution" : "positive",
        question: "Am I over budget?",
        fact: !data?.budgets.length
          ? "No budgets yet"
          : over > 0
            ? `${over} over`
            : near > 0
              ? `${near} near limit`
              : "All on track",
      },
      {
        icon: <CalendarClock />,
        tint: "coral",
        question: "What's due next?",
        fact: next ? next.name : "Nothing scheduled",
      },
      {
        icon: <Wallet />,
        tint: "teal",
        question: "How is this month going?",
        fact: noFlow ? (
          "Nothing recorded yet"
        ) : (
          <>
            <Masked>{money.compact(Math.abs(net))}</Masked> {net >= 0 ? "kept" : "short"}
          </>
        ),
      },
    ];
    return list;
  }, [data, money]);

  return (
    <div className="flex min-h-full flex-col justify-end pb-4 md:justify-center md:pb-8">
      <div className="flex flex-1 flex-col items-center justify-center py-6 text-center md:flex-none">
        <Robot size={104} follow />
        <p className="mt-6 text-[26px] font-semibold leading-tight tracking-[-0.03em]">Ask me about your money</p>
        <p className="mt-1.5 text-[15px] text-muted-foreground">I answer with your own numbers.</p>
      </div>
      <ul className="grid grid-cols-2 gap-2.5">
        {tiles.map((tile) => (
          <li key={tile.question}>
            <button
              type="button"
              onClick={() => onAsk(tile.question)}
              className="flex h-full w-full flex-col items-start rounded-[22px] bg-card p-4 text-left outline-none transition-transform hover:-translate-y-0.5 active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-ring md:bg-muted/60"
            >
              <IconChip icon={tile.icon} tint={tile.tint} />
              <span className="mt-4 text-[15px] font-medium leading-snug tracking-tight">{tile.question}</span>
              <span className="mt-1 line-clamp-1 text-[13px] text-muted-foreground">
                {data ? tile.fact : <span className="shimmer inline-block h-3 w-20 rounded-full" />}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ── Answers ──────────────────────────────────────────────────────────── */

function Thinking() {
  return (
    <div role="status" aria-label="Thinking" className="space-y-3">
      <div className="shimmer h-5 w-4/5 rounded-full" />
      <div className="shimmer h-5 w-1/2 rounded-full" />
      <div className="shimmer !mt-5 h-40 rounded-[22px]" />
    </div>
  );
}

/** Text with its amounts picked out, and hidden along with every other amount. */
function Figures({ text }: { text: string }) {
  return (
    <>
      {splitAmounts(text).map((part, i) =>
        part.amount ? (
          <span key={i} className="tabular font-semibold text-foreground">
            {part.text.endsWith("%") ? part.text : <Masked>{part.text}</Masked>}
          </span>
        ) : (
          <React.Fragment key={i}>{part.text}</React.Fragment>
        ),
      )}
    </>
  );
}

function Answer({ turn, data, onNavigate }: { turn: Turn; data?: DashboardData; onNavigate: () => void }) {
  const reduce = useReducedMotion();
  const failed = turn.status === "error";
  const needsKey = failed && /not configured/i.test(turn.reply);
  const { lead, notes, rows } = React.useMemo(
    () =>
      needsKey
        ? { lead: "Connect an AI and I can answer this in words.", notes: [], rows: [] }
        : shapeReply(turn.reply),
    [needsKey, turn.reply],
  );

  return (
    <div className="space-y-4">
      <motion.div
        initial={reduce ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 260, damping: 28 }}
        className="space-y-2"
      >
        {lead ? (
          <p className="text-[19px] font-medium leading-[1.35] tracking-[-0.015em]">
            <Figures text={lead} />
          </p>
        ) : null}
        {notes.map((note, i) => (
          <p key={i} className="text-[15px] leading-relaxed text-muted-foreground">
            <Figures text={note} />
          </p>
        ))}
        {failed ? (
          <Link
            href="/settings"
            onClick={onNavigate}
            className="!mt-3 inline-flex h-10 items-center gap-2 rounded-full bg-foreground px-4 text-sm font-medium text-background outline-none transition-transform active:scale-95 focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Settings className="h-4 w-4" aria-hidden />
            Open AI settings
          </Link>
        ) : null}
      </motion.div>

      {rows.length > 0 ? (
        <dl className="divide-y divide-border/70 rounded-[22px] bg-card px-4 md:bg-muted/60">
          {rows.map((row, i) => (
            <div key={i} className="flex items-baseline justify-between gap-4 py-2.5 text-sm">
              <dt className="min-w-0 text-muted-foreground">{row.label}</dt>
              <dd className="tabular shrink-0 text-right font-semibold">
                <Masked>{row.value}</Masked>
              </dd>
            </div>
          ))}
        </dl>
      ) : null}

      {data
        ? turn.cards.map((kind, i) => (
            <AnswerCard key={kind} kind={kind} data={data} delay={0.12 + i * 0.1} onNavigate={onNavigate} />
          ))
        : null}
    </div>
  );
}

function FollowUps({ turns, onAsk }: { turns: Turn[]; onAsk: (text: string) => void }) {
  const seen = new Set(turns.flatMap((t) => t.cards));
  const asked = new Set(turns.map((t) => t.question));
  const next = FOLLOW_UPS.filter((f) => !seen.has(f.card) && !asked.has(f.text)).slice(0, 3);
  if (next.length === 0) return null;
  return (
    <div role="group" aria-label="Ask next" className="mt-5 flex flex-wrap gap-2">
      {next.map((f) => (
        <button
          key={f.card}
          type="button"
          onClick={() => onAsk(f.text)}
          className="h-9 rounded-full px-3.5 text-[13px] font-medium outline-none ring-1 ring-border transition-[transform,background-color] hover:bg-foreground/[0.04] active:scale-95 focus-visible:ring-2 focus-visible:ring-ring"
        >
          {f.text}
        </button>
      ))}
    </div>
  );
}

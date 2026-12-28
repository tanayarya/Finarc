"use client";

import * as React from "react";
import Link from "next/link";
import * as Dialog from "@radix-ui/react-dialog";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowUp, CalendarClock, PieChart, RotateCcw, Settings, Target, Wallet, X } from "lucide-react";
import { Masked, PrivacyProvider, useMoney } from "@/components/kit/money";
import { IconChip, type Tint } from "@/components/kit/widget";
import { useDashboard, type DashboardData } from "@/hooks/use-data";
import { cardsForQuestion, rowsCovered, shapeReply, type AICard } from "@/lib/ai-cards";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import { AnswerCard, namesOnCard } from "./answer-cards";
import { DigitField, Figures } from "./digits";
import { Mascot, type Mood } from "./mascot";

/** The numbers get at least this long on screen, even when the answer comes back at once. */
const MIN_WAIT = 1500;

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

/** The assistant: a mascot in the corner that opens over a blurred page, full screen on phones. */
export function Assistant() {
  const [open, setOpen] = React.useState(false);
  const [turns, setTurns] = React.useState<Turn[]>([]);
  const nextId = React.useRef(1);
  const openerRef = React.useRef<HTMLButtonElement>(null);
  const loading = turns.some((t) => t.status === "loading");
  const reduce = useReducedMotion();
  const [hover, setHover] = React.useState(false);
  // Answers already read once don't play again when the window is reopened.
  const settled = React.useRef(new Set<number>()).current;

  const ask = async (text: string) => {
    const question = text.trim();
    if (!question || loading) return;
    haptic("tap");
    const id = nextId.current++;
    const wait = new Promise((resolve) => setTimeout(resolve, reduce ? 0 : MIN_WAIT));
    const finish = async (patch: Partial<Turn>) => {
      await wait;
      setTurns((all) => all.map((turn) => (turn.id === id ? { ...turn, ...patch } : turn)));
    };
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

  return (
    <PrivacyProvider>
      <button
        ref={openerRef}
        type="button"
        onClick={() => {
          haptic("tap");
          setHover(false);
          setOpen(true);
        }}
        onPointerEnter={(e) => setHover(e.pointerType === "mouse")}
        onPointerLeave={() => setHover(false)}
        aria-label="Open AI chat"
        className="safe-area-fab group fixed right-4 z-40 rounded-[22px] outline-none transition-transform duration-200 hover:-translate-y-0.5 active:scale-90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background md:bottom-8 md:right-8"
      >
        <Mascot
          follow
          mood={hover ? "happy" : "idle"}
          className="h-16 drop-shadow-[0_6px_12px_rgb(0_0_0/0.18)] md:h-[76px]"
        />
        <span
          aria-hidden
          className="pointer-events-none absolute right-full top-1/2 mr-3 hidden -translate-y-1/3 translate-x-1 whitespace-nowrap rounded-full bg-foreground px-3.5 py-2 text-[13px] font-medium text-background opacity-0 transition-[opacity,transform] duration-200 group-hover:translate-x-0 group-hover:opacity-100 md:block"
        >
          Ask Finarc
        </span>
      </button>
      <Dialog.Root open={open} onOpenChange={setOpen}>
        <AnimatePresence>
          {open ? (
            <AssistantPanel
              key="panel"
              turns={turns}
              loading={loading}
              settled={settled}
              onAsk={ask}
              onClear={() => setTurns([])}
              onClose={() => setOpen(false)}
              onClosed={() => openerRef.current?.focus({ preventScroll: true })}
            />
          ) : null}
        </AnimatePresence>
      </Dialog.Root>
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
  settled,
  onAsk,
  onClear,
  onClose,
  onClosed,
}: {
  turns: Turn[];
  loading: boolean;
  settled: Set<number>;
  onAsk: (text: string) => void;
  onClear: () => void;
  onClose: () => void;
  onClosed: () => void;
}) {
  const reduce = useReducedMotion();
  const phone = useIsPhone();
  const area = useVisibleArea(phone);
  const { data } = useDashboard("kind=MONTH");
  const inputRef = React.useRef<HTMLTextAreaElement>(null);
  const lastRef = React.useRef<HTMLElement>(null);
  const panelRef = React.useRef<HTMLElement>(null);
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const last = turns[turns.length - 1];
  const [input, setInput] = React.useState("");
  // Hands up for a moment when an answer lands, or when it is tapped.
  const [cheer, setCheer] = React.useState(0);
  React.useEffect(() => {
    if (cheer === 0) return;
    const timer = setTimeout(() => setCheer(0), 1600);
    return () => clearTimeout(timer);
  }, [cheer]);
  const answered = last?.status === "done" && !settled.has(last.id) ? last.id : null;
  React.useEffect(() => {
    if (answered != null) setCheer(Date.now());
  }, [answered]);
  const mood: Mood = loading ? "thinking" : cheer ? "happy" : input ? "typing" : "idle";
  // What the talk is about, from the question while it works and from the answer after.
  const subject = last ? ((loading ? cardsForQuestion(last.question)[0] : last.cards[0]) ?? null) : null;

  // A new question moves to the top, with its answer unfolding below it. Only the
  // chat itself may scroll: scrollIntoView would also drag the window around it.
  React.useEffect(() => {
    const box = scrollRef.current;
    const turn = lastRef.current;
    if (!box || !turn) return;
    const top = turn.offsetTop - parseFloat(getComputedStyle(box).paddingTop);
    box.scrollTo({ top, behavior: reduce ? "auto" : "smooth" });
  }, [last?.id, reduce]);

  const send = (text: string) => {
    if (!text.trim() || loading) return;
    onAsk(text);
    setInput("");
  };

  const offscreen = phone ? { y: "100%" } : { x: 40, scale: 0.97, opacity: 0 };
  return (
    <Dialog.Portal forceMount>
      <Dialog.Overlay asChild forceMount>
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25 }}
          className="fixed inset-0 z-50 bg-black/[0.12] backdrop-blur-[1.25px] dark:bg-black/40"
        />
      </Dialog.Overlay>
      <Dialog.Content
        asChild
        forceMount
        aria-describedby={undefined}
        onOpenAutoFocus={(e) => {
          // Desktop types straight away; on phones the keyboard would cover the suggestions.
          e.preventDefault();
          if (window.matchMedia("(pointer: fine)").matches) inputRef.current?.focus();
          else panelRef.current?.focus();
        }}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          onClosed();
        }}
      >
        <motion.aside
          ref={panelRef}
          tabIndex={-1}
          initial={reduce ? { opacity: 0 } : offscreen}
          animate={{ x: 0, y: 0, scale: 1, opacity: 1 }}
          exit={reduce ? { opacity: 0 } : offscreen}
          transition={{ type: "spring", stiffness: 340, damping: 36 }}
          style={phone && area ? { height: area.height, top: area.top } : undefined}
          className="fixed inset-x-0 top-0 z-50 flex h-dvh origin-bottom-right flex-col overflow-hidden bg-background outline-none md:inset-x-auto md:bottom-5 md:right-5 md:top-5 md:h-auto md:w-[440px] md:rounded-[32px] md:bg-card md:shadow-float md:ring-1 md:ring-border"
        >
          {/* Only this scrolls. The header floats over it, so the chat fades and blurs as it passes under. */}
          <div
            ref={scrollRef}
            className={cn(
              "relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 md:px-5",
              turns.length === 0
                ? "pt-[calc(1.25rem+env(safe-area-inset-top))]"
                : "pt-[calc(7rem+env(safe-area-inset-top))]",
            )}
          >
            {turns.length === 0 ? (
              <Welcome
                data={data}
                mood={mood}
                onHello={() => {
                  haptic("tap");
                  setCheer(Date.now());
                }}
                onAsk={send}
              />
            ) : (
              turns.map((turn) => (
                <article
                  key={turn.id}
                  ref={turn === last ? lastRef : undefined}
                  className={cn("pb-8 pt-2", turn === last && "min-h-full")}
                >
                  <p className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-[20px] rounded-br-md bg-foreground px-4 py-2.5 text-[15px] leading-snug text-background">
                    {turn.question}
                  </p>
                  <div className="mt-6">
                    {turn.status === "loading" ? (
                      <Thinking />
                    ) : (
                      <Answer turn={turn} data={data} settled={settled} onNavigate={onClose} />
                    )}
                  </div>
                  {turn === last && turn.status !== "loading" ? <FollowUps turns={turns} onAsk={send} /> : null}
                </article>
              ))
            )}
          </div>

          <Dialog.Title className="sr-only">Finarc AI</Dialog.Title>
          <header className="pointer-events-none absolute inset-x-0 top-0 z-10 h-[calc(7.75rem+env(safe-area-inset-top))]">
            {turns.length > 0 ? <ProgressiveBlur /> : null}
            <div className="pointer-events-auto absolute inset-x-0 top-[env(safe-area-inset-top)] grid grid-cols-[1fr_auto_1fr] items-start px-3.5 pt-3.5 md:px-4 md:pt-4">
              <div>
                {turns.length > 0 ? (
                  <HeaderButton label="Clear chat" onClick={onClear}>
                    <RotateCcw className="h-[18px] w-[18px]" />
                  </HeaderButton>
                ) : null}
              </div>
              {turns.length > 0 ? (
                <button
                  type="button"
                  tabIndex={-1}
                  aria-hidden
                  onClick={() => {
                    haptic("tap");
                    setCheer(Date.now());
                  }}
                  className="flex flex-col items-center outline-none"
                >
                  <Mascot mood={mood} holding={subject} follow className="h-[68px]" />
                  <span className="mt-0.5 text-[13px] font-semibold tracking-tight">Finarc AI</span>
                </button>
              ) : (
                <span />
              )}
              <HeaderButton label="Close AI chat" onClick={onClose} className="justify-self-end">
                <X className="h-5 w-5" />
              </HeaderButton>
            </div>
          </header>

          <p role="status" className="sr-only">
            {loading ? "Working on it" : last ? <Figures text={last.reply} /> : null}
          </p>

          <Composer inputRef={inputRef} input={input} loading={loading} onInput={setInput} onSend={() => send(input)} />
        </motion.aside>
      </Dialog.Content>
    </Dialog.Portal>
  );
}

/** Three light blurs, each a little stronger and shorter than the last, so the chat softens towards the top. */
function ProgressiveBlur() {
  return (
    <div aria-hidden className="absolute inset-0">
      {[
        { blur: 1, from: 60, to: 100 },
        { blur: 2.5, from: 36, to: 76 },
        { blur: 5, from: 10, to: 52 },
      ].map(({ blur, from, to }) => {
        const mask = `linear-gradient(to bottom, #000 ${from}%, transparent ${to}%)`;
        return (
          <div
            key={blur}
            className="absolute inset-0"
            style={{
              backdropFilter: `blur(${blur}px)`,
              WebkitBackdropFilter: `blur(${blur}px)`,
              maskImage: mask,
              WebkitMaskImage: mask,
            }}
          />
        );
      })}
      <div className="absolute inset-0 bg-gradient-to-b from-background/90 via-background/45 to-transparent md:from-card/90 md:via-card/45" />
    </div>
  );
}

function Composer({
  inputRef,
  input,
  loading,
  onInput,
  onSend,
}: {
  inputRef: React.RefObject<HTMLTextAreaElement>;
  input: string;
  loading: boolean;
  onInput: (text: string) => void;
  onSend: () => void;
}) {
  // The input grows with the text, up to five lines.
  React.useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, [input, inputRef]);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSend();
      }}
      className="shrink-0 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-1 md:px-4 md:pb-4"
    >
      <div className="flex items-end gap-2 rounded-[28px] bg-card p-1.5 pl-5 shadow-card md:bg-muted md:shadow-none">
        <textarea
          ref={inputRef}
          rows={1}
          value={input}
          onChange={(e) => onInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            onSend();
          }}
          aria-label="Ask about your money"
          placeholder="Ask about your money"
          enterKeyHint="send"
          className="no-scrollbar my-2.5 max-h-[120px] min-h-6 min-w-0 flex-1 resize-none bg-transparent text-base leading-6 outline-none placeholder:text-muted-foreground"
        />
        <button
          type="submit"
          aria-label="Send"
          disabled={loading || !input.trim()}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-foreground text-background outline-none transition-[transform,background-color,color] active:scale-90 focus-visible:ring-2 focus-visible:ring-ring disabled:bg-foreground/[0.07] disabled:text-muted-foreground"
        >
          <ArrowUp className="h-5 w-5" strokeWidth={2.2} />
        </button>
      </div>
    </form>
  );
}

function HeaderButton({
  label,
  onClick,
  className,
  children,
}: {
  label: string;
  onClick: () => void;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={cn(
        "grid h-11 w-11 place-items-center rounded-full bg-card/80 text-foreground shadow-card outline-none ring-1 ring-border transition-transform active:scale-90 focus-visible:ring-2 focus-visible:ring-ring md:h-10 md:w-10",
        className,
      )}
    >
      {children}
    </button>
  );
}

/* ── First screen ─────────────────────────────────────────────────────── */

function Welcome({
  data,
  mood,
  onHello,
  onAsk,
}: {
  data?: DashboardData;
  mood: Mood;
  onHello: () => void;
  onAsk: (text: string) => void;
}) {
  const money = useMoney();
  const [holding, setHolding] = React.useState<AICard | null>(null);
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
    const list: Array<{ icon: React.ReactNode; tint: Tint; card: AICard; question: string; fact: React.ReactNode }> = [
      {
        icon: <PieChart />,
        tint: "violet",
        card: "spending",
        question: "Where did my money go?",
        fact: top ? `Mostly ${top.name}` : "No spending yet",
      },
      {
        icon: <Target />,
        tint: over > 0 ? "negative" : near > 0 ? "caution" : "positive",
        card: "budgets",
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
        card: "upcoming",
        question: "What's due next?",
        fact: next ? next.name : "Nothing scheduled",
      },
      {
        icon: <Wallet />,
        tint: "teal",
        card: "cashflow",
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
      <div className="flex flex-1 flex-col items-center justify-center pb-6 text-center md:flex-none">
        <button type="button" tabIndex={-1} aria-hidden onClick={onHello} className="outline-none">
          <Mascot mood={mood} holding={holding} follow className="h-[164px]" />
        </button>
        <p className="mt-4 text-[26px] font-semibold leading-tight tracking-[-0.03em]">Ask me about your money</p>
        <p className="mt-1.5 text-[15px] text-muted-foreground">I answer with your own numbers.</p>
      </div>
      <ul className="grid grid-cols-2 gap-2.5">
        {tiles.map((tile) => (
          <li key={tile.question}>
            <button
              type="button"
              onClick={() => onAsk(tile.question)}
              onPointerEnter={() => setHolding(tile.card)}
              onPointerLeave={() => setHolding(null)}
              onFocus={() => setHolding(tile.card)}
              onBlur={() => setHolding(null)}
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

/** While the answer is worked out: a chart of numbers that never sits still. */
function Thinking() {
  return (
    <div>
      <p className="text-[19px] font-medium leading-[1.35] tracking-[-0.015em] text-muted-foreground">
        Running your numbers
      </p>
      <DigitField className="mt-4 h-36 w-full text-foreground" />
    </div>
  );
}

function Answer({
  turn,
  data,
  settled,
  onNavigate,
}: {
  turn: Turn;
  data?: DashboardData;
  settled: Set<number>;
  onNavigate: () => void;
}) {
  const [play] = React.useState(() => !settled.has(turn.id));
  React.useEffect(() => {
    settled.add(turn.id);
  }, [settled, turn.id]);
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

  // A list the card below already draws isn't written out as well.
  const listed =
    data != null &&
    rowsCovered(
      rows,
      turn.cards.flatMap((kind) => namesOnCard(kind, data)),
    );

  return (
    <div className="space-y-4">
      <motion.div
        initial={reduce || !play ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 260, damping: 28 }}
        className="space-y-2"
      >
        {lead ? (
          <p className="text-[19px] font-medium leading-[1.35] tracking-[-0.015em]">
            <Figures text={lead} play={play} />
          </p>
        ) : null}
        {notes.map((note, i) => (
          <p key={i} className="text-[15px] leading-relaxed text-muted-foreground">
            <Figures text={note} play={play} delay={350} />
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

      {rows.length > 0 && !listed ? (
        <dl className="divide-y divide-border/70 rounded-[22px] bg-card px-4 md:bg-muted/60">
          {rows.map((row, i) => (
            <div key={i} className="flex items-baseline justify-between gap-4 py-2.5 text-sm">
              <dt className="min-w-0 text-muted-foreground">{row.label}</dt>
              <dd className="tabular shrink-0 text-right font-semibold">
                {/\d%$/.test(row.value) ? (
                  <Figures text={row.value} play={play} delay={300 + i * 90} />
                ) : (
                  <Masked>
                    <Figures text={row.value} play={play} delay={300 + i * 90} />
                  </Masked>
                )}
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

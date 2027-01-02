"use client";

import * as React from "react";
import Link from "next/link";
import * as Dialog from "@radix-ui/react-dialog";
import { AnimatePresence, motion, useMotionValue, useReducedMotion } from "motion/react";
import { ArrowUp, Check, Copy, RefreshCw, RotateCcw, Settings, Square, X } from "lucide-react";
import { Meter } from "@/components/charts/meter";
import { Masked, PrivacyProvider } from "@/components/kit/money";
import { useDashboard, type DashboardData } from "@/hooks/use-data";
import { amountOf, cardsForQuestion, rowsCovered, shapeReply, type AICard } from "@/lib/ai-cards";
import { recallChat, rememberChat, type ChatTurn } from "@/lib/chat-memory";
import { openingSession } from "@/lib/fetcher";
import { markFresh } from "@/lib/fresh-items";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import { AnswerCard, namesOnCard } from "./answer-cards";
import { DigitField, Figures } from "./digits";
import { EntryCard, refreshMoney } from "./entry-card";
import { Flight, rise } from "./flight";
import { Mascot, type Mood } from "./mascot";
import { readEvents } from "./read-stream";
import { Welcome } from "./welcome";

/** The numbers get at least this long on screen, even when the answer comes back at once. */
const MIN_WAIT = 700;

type Turn = ChatTurn;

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
  const [turns, setTurns] = React.useState<Turn[]>(() => (typeof window === "undefined" ? [] : recallChat()));
  const nextId = React.useRef(Math.max(0, ...turns.map((t) => t.id)) + 1);
  const asking = React.useRef<AbortController | null>(null);
  React.useEffect(() => rememberChat(turns), [turns]);
  const openerRef = React.useRef<HTMLButtonElement>(null);
  const loading = turns.some((t) => t.status === "loading");
  const reduce = useReducedMotion();
  const [hover, setHover] = React.useState(false);
  // The mascot is in one place at a time: gone from the corner until the window has closed.
  const [away, setAway] = React.useState(false);
  const [landed, setLanded] = React.useState(false);
  React.useEffect(() => {
    if (!landed) return;
    const timer = setTimeout(() => setLanded(false), 900);
    return () => clearTimeout(timer);
  }, [landed]);
  // Answers already read once don't play again when the window is reopened.
  const settled = React.useRef(new Set<number>(turns.map((t) => t.id))).current;

  /** `again` answers that turn afresh instead of adding a new one. */
  const ask = async (text: string, again?: Turn) => {
    const question = text.trim();
    if (!question || loading) return;
    // What was said before, so a follow-up is understood as one.
    const before = again ? turns.filter((t) => t.id < again.id) : turns;
    const history = before
      .filter((t) => t.status === "done")
      .slice(-12)
      .map(({ question, reply, recorded }) => ({ question, reply, recorded }));
    const request = new AbortController();
    asking.current = request;
    haptic("tap");
    const id = nextId.current++;
    const began = Date.now();
    const update = (patch: Partial<Turn> | ((turn: Turn) => Partial<Turn>)) => {
      if (request.signal.aborted) return;
      setTurns((all) => all.map((t) => (t.id === id ? { ...t, ...(typeof patch === "function" ? patch(t) : patch) } : t)));
    };
    /** So the numbers don't just flash by when the answer is quick. */
    const settle = () => new Promise((resolve) => setTimeout(resolve, reduce ? 0 : Math.max(0, MIN_WAIT - (Date.now() - began))));
    // Something saved before the answer broke off still counts as an answer.
    const failWith = (message: string) =>
      update((turn) =>
        turn.recorded?.length
          ? { status: "done", reply: turn.reply || "Saved.", looking: undefined }
          : { status: "error", reply: message, cards: cardsForQuestion(question), looking: undefined },
      );
    setTurns((all) => [
      ...all.filter((t) => t.id !== again?.id),
      { id, question, status: "loading", reply: "", cards: [] },
    ]);

    try {
      // Waits for the pass that opens the app, as every other request does.
      await openingSession();
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: question, history, stream: true }),
        signal: request.signal,
      });
      if (!res.ok || !res.body) {
        const json = await res.json().catch(() => null);
        return failWith(json?.error?.message ?? "Something went wrong");
      }
      let finished = false;
      for await (const event of readEvents(res.body)) {
        if (event.type === "look") update({ looking: event.label });
        else if (event.type === "text") {
          if (event.text) await settle();
          update({ reply: event.text });
        } else if (event.type === "recorded") {
          markFresh(event.id);
          update((turn) => ({ recorded: [...(turn.recorded ?? []), event.id] }));
          void refreshMoney();
        } else if (event.type === "error") {
          finished = true;
          failWith(event.message);
        } else {
          finished = true;
          await settle();
          const { reply, cards, next, sources, recorded, changed } = event;
          update({ status: "done", reply, cards, next, sources, recorded, looking: undefined });
          if (changed.length > 0) void refreshMoney();
        }
      }
      if (!finished) failWith("The answer broke off. Try again.");
    } catch {
      // Stopped on purpose: the question has already been taken back.
      if (!request.signal.aborted) failWith("Couldn't reach the AI. Check your connection or AI settings.");
    }
  };

  /** Takes the question back; returns it so it can be changed and asked again. */
  const stop = () => {
    asking.current?.abort();
    const waiting = turns.find((t) => t.status === "loading");
    // What was already said or saved stays; only an empty answer is taken back.
    const keep = Boolean(waiting && (waiting.reply || waiting.recorded?.length));
    setTurns((all) =>
      all.flatMap((t): Turn[] =>
        t.status !== "loading" ? [t] : keep ? [{ ...t, status: "done", reply: t.reply || "Saved.", looking: undefined }] : [],
      ),
    );
    return keep ? "" : (waiting?.question ?? "");
  };

  return (
    <PrivacyProvider>
      <button
        ref={openerRef}
        type="button"
        onClick={() => {
          haptic("tap");
          setHover(false);
          setAway(true);
          setOpen(true);
        }}
        onPointerEnter={(e) => setHover(e.pointerType === "mouse")}
        onPointerLeave={() => setHover(false)}
        aria-label="Open AI chat"
        className={cn(
          "safe-area-fab group fixed right-4 z-40 rounded-[22px] outline-none transition-transform duration-200 hover:-translate-y-0.5 active:scale-90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background md:bottom-8 md:right-8",
          away && "pointer-events-none opacity-0",
        )}
      >
        <Mascot
          follow
          mood={hover || landed ? "happy" : "idle"}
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
        <AnimatePresence
          onExitComplete={() => {
            setAway(false);
            setLanded(true);
          }}
        >
          {open ? (
            <AssistantPanel
              key="panel"
              corner={openerRef}
              turns={turns}
              loading={loading}
              settled={settled}
              onAsk={ask}
              onStop={stop}
              onClear={() => {
                asking.current?.abort();
                setTurns([]);
              }}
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
  corner,
  turns,
  loading,
  settled,
  onAsk,
  onStop,
  onClear,
  onClose,
  onClosed,
}: {
  corner: React.RefObject<HTMLButtonElement>;
  turns: Turn[];
  loading: boolean;
  settled: Set<number>;
  onAsk: (text: string, again?: Turn) => void;
  onStop: () => string;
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
  // Hands up for a moment when an answer lands, when it is tapped, and on the way in.
  const [cheer, setCheer] = React.useState(() => Date.now());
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

  const clipPath = useMotionValue("none");
  const opacity = useMotionValue(0);
  const [flying, setFlying] = React.useState(!reduce);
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
          style={{ clipPath, opacity, ...(phone && area ? { height: area.height, top: area.top } : null) }}
          className="fixed inset-x-0 top-0 z-50 flex h-dvh flex-col overflow-hidden bg-background outline-none md:inset-x-auto md:bottom-5 md:right-5 md:top-5 md:h-auto md:w-[440px] md:rounded-[32px] md:bg-card md:shadow-float md:ring-1 md:ring-border"
        >
          {/* Only this scrolls. The header floats over it, so the chat fades and blurs as it passes under. */}
          <div
            ref={scrollRef}
            className={cn(
              "relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 md:px-5",
              turns.length === 0
                ? "pt-[calc(1.375rem+env(safe-area-inset-top))]"
                : "pt-[calc(7rem+env(safe-area-inset-top))]",
            )}
          >
            {turns.length === 0 ? (
              <Welcome
                data={data}
                mood={mood}
                flying={flying}
                onHello={() => {
                  haptic("tap");
                  setCheer(Date.now());
                }}
                onAsk={send}
                onNavigate={onClose}
              />
            ) : (
              turns.map((turn) => (
                <motion.article
                  key={turn.id}
                  {...rise(0.16)}
                  ref={turn === last ? lastRef : undefined}
                  className={cn("pb-8 pt-2", turn === last && "min-h-full")}
                >
                  <p className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-[20px] rounded-br-md bg-foreground px-4 py-2.5 text-[15px] leading-snug text-background">
                    {turn.question}
                  </p>
                  <div className="mt-6">
                    {turn.status === "loading" && !turn.reply && !turn.recorded?.length ? (
                      <Thinking looking={turn.looking} />
                    ) : (
                      <Answer
                        turn={turn}
                        data={data}
                        settled={settled}
                        onNavigate={onClose}
                        // Asking again would save it again.
                        onAgain={turn === last && !turn.recorded?.length ? () => onAsk(turn.question, turn) : undefined}
                      />
                    )}
                  </div>
                  {turn === last && turn.status !== "loading" && !turn.recorded?.length ? <FollowUps turns={turns} onAsk={send} /> : null}
                </motion.article>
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
                  <span data-seat className={cn("block", flying && "opacity-0")}>
                    <Mascot mood={mood} holding={subject} follow className="h-[68px]" />
                  </span>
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
            {loading ? (last?.looking ?? "Working on it") : last ? <Figures text={last.reply} /> : null}
          </p>

          <motion.div {...rise(0.34)} className="shrink-0">
            <Composer
              inputRef={inputRef}
              input={input}
              loading={loading}
              onInput={setInput}
              onSend={() => send(input)}
              onStop={() => {
                haptic("tap");
                const question = onStop();
                setInput((typed) => typed || question);
              }}
            />
          </motion.div>
        </motion.aside>
      </Dialog.Content>
      <div className="contents">
        <Flight
          corner={corner}
          panel={panelRef}
          clip={clipPath}
          opacity={opacity}
          mood={mood}
          holding={subject}
          onFlying={setFlying}
        />
      </div>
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
  onStop,
}: {
  inputRef: React.RefObject<HTMLTextAreaElement>;
  input: string;
  loading: boolean;
  onInput: (text: string) => void;
  onSend: () => void;
  onStop: () => void;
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
          type={loading ? "button" : "submit"}
          aria-label={loading ? "Stop" : "Send"}
          onClick={(e) => {
            if (!loading) return;
            // Stopping turns this back into the send button, which the same click would then press.
            e.preventDefault();
            onStop();
          }}
          disabled={!loading && !input.trim()}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-foreground text-background outline-none transition-[transform,background-color,color] active:scale-90 focus-visible:ring-2 focus-visible:ring-ring disabled:bg-foreground/[0.07] disabled:text-muted-foreground"
        >
          {loading ? (
            <Square className="h-3.5 w-3.5 fill-current" aria-hidden />
          ) : (
            <ArrowUp className="h-5 w-5" strokeWidth={2.2} aria-hidden />
          )}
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

/* ── Answers ──────────────────────────────────────────────────────────── */

/** While the answer is worked out: a chart of numbers that never sits still. */
function Thinking({ looking }: { looking?: string }) {
  return (
    <div>
      <p className="truncate text-[19px] font-medium leading-[1.35] tracking-[-0.015em] text-muted-foreground">
        {looking ?? "Running your numbers"}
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
  onAgain,
}: {
  turn: Turn;
  data?: DashboardData;
  settled: Set<number>;
  onNavigate: () => void;
  /** Asks the same question again; only the latest answer offers it. */
  onAgain?: () => void;
}) {
  const [play] = React.useState(() => !settled.has(turn.id));
  React.useEffect(() => {
    settled.add(turn.id);
  }, [settled, turn.id]);
  const reduce = useReducedMotion();
  const failed = turn.status === "error";
  const writing = turn.status === "loading";
  const needsKey = failed && /not configured/i.test(turn.reply);
  const { lead, notes, rows } = React.useMemo(
    () =>
      needsKey
        ? { lead: "Connect an AI and I can answer this in words.", notes: [], rows: [] }
        : shapeReply(turn.reply, writing),
    [needsKey, turn.reply, writing],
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
            href="/settings?tab=ai"
            onClick={onNavigate}
            className="!mt-3 inline-flex h-10 items-center gap-2 rounded-full bg-foreground px-4 text-sm font-medium text-background outline-none transition-transform active:scale-95 focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Settings className="h-4 w-4" aria-hidden />
            Open AI settings
          </Link>
        ) : null}
      </motion.div>

      {rows.length > 0 && !listed ? <AnswerRows rows={rows} play={play} /> : null}

      {/* A longer list is its own chart; the whole picture beside it would only distract. */}
      {data && (listed || rows.length < 3)
        ? turn.cards.map((kind, i) => (
            <AnswerCard key={kind} kind={kind} data={data} delay={0.12 + i * 0.1} onNavigate={onNavigate} />
          ))
        : null}

      {turn.recorded?.map((id, i) => <EntryCard key={id} id={id} delay={0.1 + i * 0.08} />)}

      {writing ? null : <AnswerFooter turn={turn} onAgain={onAgain} />}
    </div>
  );
}

/** A written list. Amounts also get bars, so the big ones show before the figures are read. */
function AnswerRows({ rows, play }: { rows: Array<{ label: string; value: string }>; play: boolean }) {
  const sizes = rows.map((row) => amountOf(row.value));
  const largest = Math.max(...sizes.map((size) => size ?? 0));
  const bars = rows.length > 1 && largest > 0 && sizes.every((size) => size !== null);
  return (
    <dl className={cn("rounded-[22px] bg-card px-4 md:bg-muted/60", bars ? "space-y-3 py-4" : "divide-y divide-border/70")}>
      {rows.map((row, i) => (
        <div key={i} className={cn("text-sm", !bars && "py-2.5")}>
          <div className="flex items-baseline justify-between gap-4">
            <dt className={cn("min-w-0", bars ? "font-medium" : "text-muted-foreground")}>{row.label}</dt>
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
          {bars ? (
            <Meter
              value={(sizes[i] ?? 0) / largest}
              color="hsl(var(--foreground) / 0.75)"
              height={6}
              delay={0.15 + i * 0.05}
              className="mt-1.5 bg-foreground/[0.06]"
            />
          ) : null}
        </div>
      ))}
    </dl>
  );
}

/** Quiet last line: what was looked up, and the two things to do with an answer. */
function AnswerFooter({ turn, onAgain }: { turn: Turn; onAgain?: () => void }) {
  const [copied, setCopied] = React.useState(false);
  React.useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(timer);
  }, [copied]);
  const failed = turn.status === "error";
  return (
    <div className="flex items-center gap-1">
      <p className="min-w-0 flex-1 truncate text-xs text-muted-foreground" title={turn.sources?.join(" · ")}>
        {turn.sources?.length ? `Looked up ${turn.sources.join(" · ")}` : null}
      </p>
      {failed ? null : (
        <QuietButton
          label={copied ? "Copied" : "Copy answer"}
          onClick={async () => {
            haptic("tap");
            await navigator.clipboard.writeText(turn.reply).then(() => setCopied(true), () => {});
          }}
        >
          {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
        </QuietButton>
      )}
      {onAgain ? (
        <QuietButton label="Try again" onClick={onAgain}>
          <RefreshCw className="h-4 w-4" />
        </QuietButton>
      ) : null}
    </div>
  );
}

function QuietButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted-foreground outline-none transition-[color,background-color,transform] hover:bg-foreground/[0.05] hover:text-foreground active:scale-90 focus-visible:ring-2 focus-visible:ring-ring"
    >
      {children}
    </button>
  );
}

function FollowUps({ turns, onAsk }: { turns: Turn[]; onAsk: (text: string) => void }) {
  const seen = new Set(turns.flatMap((t) => t.cards));
  const asked = new Set(turns.map((t) => t.question));
  // What fits the answer just given; the usual questions when it suggested none.
  const fitting = (turns[turns.length - 1]?.next ?? []).filter((text) => !asked.has(text));
  const next =
    fitting.length > 0
      ? fitting
      : FOLLOW_UPS.filter((f) => !seen.has(f.card) && !asked.has(f.text))
          .slice(0, 3)
          .map((f) => f.text);
  if (next.length === 0) return null;
  return (
    <div role="group" aria-label="Ask next" className="mt-4 flex flex-wrap gap-2">
      {next.map((text) => (
        <button
          key={text}
          type="button"
          onClick={() => onAsk(text)}
          className="h-9 rounded-full px-3.5 text-[13px] font-medium outline-none ring-1 ring-border transition-[transform,background-color] hover:bg-foreground/[0.04] active:scale-95 focus-visible:ring-2 focus-visible:ring-ring"
        >
          {text}
        </button>
      ))}
    </div>
  );
}

/**
 * Page smoke test: opens every page at phone and desktop size in a headless
 * Chromium-family browser (Chrome, Brave, Edge or Chromium; no npm packages)
 * and fails on crashes, console errors, sideways overflow or error screens.
 *
 *   SMOKE_URL=http://localhost:3100 SMOKE_PIN=135790 npm run test:pages
 *
 * Point it at a server running on the smoke database (see seed.ts), never at
 * real data. Screenshots go to SMOKE_SHOTS (default: .smoke-shots/).
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const BASE = process.env.SMOKE_URL ?? "http://localhost:3100";
const PIN = process.env.SMOKE_PIN ?? "";
const SHOTS = process.env.SMOKE_SHOTS ?? path.join(process.cwd(), ".smoke-shots");
const THEME = (process.env.SMOKE_THEME ?? "dark") as "dark" | "light";
const BROWSERS = [
  process.env.CHROME_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].filter((p): p is string => Boolean(p));

const VIEWPORTS = [
  { name: "phone", width: 375, height: 812, mobile: true },
  { name: "desktop", width: 1440, height: 900, mobile: false },
];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* ── Minimal DevTools protocol client ─────────────────────────────────────── */

type Listener = (params: Record<string, unknown>) => void;
class Cdp {
  private id = 0;
  private pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
  private listeners = new Map<string, Listener[]>();
  constructor(private ws: WebSocket) {
    ws.addEventListener("message", (event) => {
      const msg = JSON.parse(String(event.data));
      if (msg.id && this.pending.has(msg.id)) {
        const p = this.pending.get(msg.id)!;
        this.pending.delete(msg.id);
        if (msg.error) p.reject(new Error(msg.error.message));
        else p.resolve(msg.result);
      } else if (msg.method) {
        for (const fn of this.listeners.get(msg.method) ?? []) fn(msg.params);
      }
    });
  }
  static async connect(url: string) {
    const ws = new WebSocket(url);
    await new Promise((resolve, reject) => {
      ws.addEventListener("open", resolve, { once: true });
      ws.addEventListener("error", reject, { once: true });
    });
    return new Cdp(ws);
  }
  send<T = Record<string, unknown>>(method: string, params: Record<string, unknown> = {}) {
    const id = (this.id += 1);
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise<T>((resolve, reject) =>
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject }),
    );
  }
  on(method: string, fn: Listener) {
    this.listeners.set(method, [...(this.listeners.get(method) ?? []), fn]);
  }
  close() {
    this.ws.close();
  }
}

async function launchBrowser() {
  const exe = BROWSERS.find((p) => existsSync(p));
  if (!exe) throw new Error("No Chrome/Brave/Edge/Chromium found. Set CHROME_PATH.");
  const profile = mkdtempSync(path.join(tmpdir(), "finarc-smoke-"));
  const port = 9300 + Math.floor(Math.random() * 500);
  const child = spawn(exe, [
    "--headless=new",
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-extensions",
    "--hide-scrollbars",
    "about:blank",
  ]);
  for (let i = 0; i < 50; i += 1) {
    try {
      const list = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()) as Array<{
        type: string;
        webSocketDebuggerUrl: string;
      }>;
      const page = list.find((t) => t.type === "page");
      if (page) return { child, page: await Cdp.connect(page.webSocketDebuggerUrl) };
    } catch {
      /* not up yet */
    }
    await sleep(200);
  }
  child.kill();
  throw new Error("Browser did not start");
}

/* ── The test ─────────────────────────────────────────────────────────────── */

async function signIn() {
  const res = await fetch(`${BASE}/api/auth/verify`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ pin: PIN }),
  });
  if (!res.ok) throw new Error(`Sign-in failed (${res.status}). Is SMOKE_PIN right?`);
  const cookie = res.headers.get("set-cookie")?.match(/finarc_session=([^;]+)/)?.[1];
  if (!cookie) throw new Error("No session cookie returned");
  return cookie;
}

async function pages(cookie: string) {
  const res = await fetch(`${BASE}/api/accounts`, { headers: { cookie: `finarc_session=${cookie}` } });
  const accounts = ((await res.json()) as { data: Array<{ id: string; type: string }> }).data;
  const byType = (type: string) => accounts.find((a) => a.type === type)?.id;
  return [
    "/",
    "/transactions",
    "/transactions?tab=dues",
    "/accounts",
    ...["SAVINGS", "CREDIT", "LOAN"].flatMap((t) => (byType(t) ? [`/accounts/${byType(t)}`] : [])),
    "/budgets",
    "/investments",
    "/recurring",
    "/reports",
    "/settings",
    "/vault",
  ];
}

interface Result {
  page: string;
  viewport: string;
  problems: string[];
}

async function main() {
  const cookie = await signIn();
  const paths = await pages(cookie);
  // Compile every page once so slow first builds don't look like failures.
  for (const p of paths) await fetch(BASE + p, { headers: { cookie: `finarc_session=${cookie}` } }).catch(() => null);

  mkdirSync(SHOTS, { recursive: true });
  const { child, page } = await launchBrowser();
  const results: Result[] = [];
  let current: string[] = [];
  page.on("Runtime.exceptionThrown", (p) => {
    const d = p.exceptionDetails as { exception?: { description?: string }; text?: string };
    current.push(`exception: ${(d.exception?.description ?? d.text ?? "").split("\n")[0]}`);
  });
  page.on("Runtime.consoleAPICalled", (p) => {
    if (p.type !== "error") return;
    const args = (p.args as Array<{ value?: unknown; description?: string }>).map(
      (a) => a.value ?? a.description ?? "",
    );
    const text = args.join(" ");
    if (/Download the React DevTools|Fast Refresh/.test(text)) return;
    current.push(`console.error: ${text.slice(0, 160)}`);
  });
  // API requests still in flight, by id (a redirect reuses its id).
  const apiIds = new Set<string>();
  page.on("Network.requestWillBeSent", (p) => {
    if (String((p.request as { url: string }).url).includes("/api/")) apiIds.add(String(p.requestId));
  });
  const settle = (p: Record<string, unknown>) => {
    apiIds.delete(String(p.requestId));
  };
  page.on("Network.loadingFinished", settle);
  page.on("Network.loadingFailed", settle);
  page.on("Network.responseReceived", (p) => {
    const r = p.response as { url: string; status: number };
    if (r.url.includes("/api/") && r.status >= 400) current.push(`HTTP ${r.status}: ${r.url.replace(BASE, "")}`);
  });

  try {
    await page.send("Runtime.enable");
    await page.send("Network.enable");
    await page.send("Page.enable");
    const host = new URL(BASE).hostname;
    await page.send("Network.setCookie", {
      name: "finarc_session",
      value: cookie,
      domain: host,
      path: "/",
      httpOnly: true,
    });
    await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: THEME }] });
    // The app keeps its own theme choice (default dark); pin it for this run.
    await page.send("Page.addScriptToEvaluateOnNewDocument", {
      source: `try { localStorage.setItem("theme", ${JSON.stringify(THEME)}); } catch {}`,
    });

    for (const vp of VIEWPORTS) {
      await page.send("Emulation.setDeviceMetricsOverride", {
        width: vp.width,
        height: vp.height,
        deviceScaleFactor: 1,
        mobile: vp.mobile,
      });
      await page.send("Emulation.setTouchEmulationEnabled", { enabled: vp.mobile });
      for (const p of paths) {
        current = [];
        apiIds.clear();
        await page.send("Page.navigate", { url: BASE + p });
        // Data loads after the first paint: wait until loading placeholders are
        // gone and API requests have settled (up to 25s), then a short beat for
        // entrance animations.
        const started = Date.now();
        await sleep(800);
        while (Date.now() - started < 25_000) {
          const busy = await page.send<{ result: { value: number } }>("Runtime.evaluate", {
            returnByValue: true,
            expression: `document.querySelector("main") ? document.querySelectorAll(".animate-pulse").length : -1`,
          });
          if (busy.result.value === 0 && apiIds.size === 0) break;
          await sleep(400);
        }
        if (Date.now() - started >= 25_000) current.push("still loading after 25s");
        await sleep(900);
        const check = await page.send<{ result: { value: string } }>("Runtime.evaluate", {
          returnByValue: true,
          expression: `JSON.stringify((() => {
            const doc = document.documentElement;
            const text = document.body.innerText;
            const wide = [...document.querySelectorAll("body *")].filter((el) => {
              const r = el.getBoundingClientRect();
              return r.width > 0 && r.right > innerWidth + 1 && getComputedStyle(el).position !== "fixed"
                && !el.closest("[data-radix-scroll-area-viewport], .overflow-x-auto, .overflow-auto, .overflow-x-scroll, [data-sonner-toaster]");
            }).slice(0, 3).map((el) => el.tagName.toLowerCase() + "." + String(el.className).split(" ").slice(0, 3).join("."));
            return {
              overflow: doc.scrollWidth > innerWidth + 1 ? doc.scrollWidth - innerWidth : 0,
              wide,
              locked: /Enter (your )?PIN|Unlock Finarc/i.test(text) && !document.querySelector("main"),
              crashed: /Application error|Unhandled Runtime Error|Something went wrong|This page could not be found/i.test(text),
              main: Boolean(document.querySelector("main")),
            };
          })())`,
        });
        const state = JSON.parse(check.result.value) as {
          overflow: number;
          wide: string[];
          locked: boolean;
          crashed: boolean;
          main: boolean;
        };
        const problems = [...current];
        if (state.locked) problems.push("still on the lock screen");
        if (state.crashed) problems.push("error screen shown");
        if (!state.main) problems.push("no <main> rendered");
        if (state.overflow > 0)
          problems.push(`page scrolls sideways by ${state.overflow}px (${state.wide.join(", ")})`);
        const shot = await page.send<{ data: string }>("Page.captureScreenshot", {
          format: "png",
          captureBeyondViewport: false,
        });
        const file = `${vp.name}-${THEME}-${p.replace(/[/?=]+/g, "_").replace(/^_|_$/g, "") || "dashboard"}.png`;
        writeFileSync(path.join(SHOTS, file), Buffer.from(shot.data, "base64"));
        results.push({ page: p, viewport: vp.name, problems });
        console.log(
          `${problems.length ? "✖" : "✔"} ${vp.name.padEnd(7)} ${p}${problems.length ? `\n    ${problems.join("\n    ")}` : ""}`,
        );
      }
    }
  } finally {
    page.close();
    child.kill();
  }

  const failed = results.filter((r) => r.problems.length);
  console.log(
    `\n${results.length - failed.length}/${results.length} page checks passed (${THEME} theme). Screenshots: ${SHOTS}`,
  );
  if (failed.length) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

/**
 * Renders the assistant's mascot from scene.html into public/mascot.
 *
 *   node scripts/mascot/render.mjs [output folder]
 *
 * Needs a Chromium-family browser; set CHROME_PATH if it isn't found.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.resolve(process.argv[2] ?? path.join(here, "../../public/mascot"));
const browser = [
  process.env.CHROME_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].find((p) => p && existsSync(p));
if (!browser) throw new Error("No Chromium-family browser found. Set CHROME_PATH.");

// Name, shape in scene.html, size in pixels, view (centre x, centre y, half width), colours.
const BODY = [0, 0.16, 1.2];
const LIMB = [0, 0, 0.45];
const ITEM = [0, 0, 0.72];
const PIECES = [
  ...[["", "#17171a"], ["-dark", "#34343b"]].flatMap(([suffix, ink]) => [
    [`body${suffix}`, 0, 520, BODY, [ink]],
    [`hand${suffix}`, 10, 160, LIMB, [ink]],
    [`foot${suffix}`, 11, 180, LIMB, [ink]],
  ]),
  ["bag", 20, 280, ITEM, ["#e8455a", "#ffb3bc"]],
  ["target", 21, 280, ITEM, ["#ef5350", "#ffffff"]],
  ["calendar", 22, 280, ITEM, ["#f2683c", "#ffffff", "#3a3a40"]],
  ["card", 23, 280, ITEM, ["#2f9e8f", "#ffd66b", "#14453f"]],
  ["bars", 24, 280, ITEM, ["#2fbf74", "#e9f7ef"]],
  ["coin", 25, 280, ITEM, ["#f7b32b", "#fff0b8"]],
  ["piggy", 26, 280, ITEM, ["#f48fb1", "#f48fb1", "#5a2338"]],
  ["wallet", 27, 280, ITEM, ["#a8703d", "#f7c65b", "#5fbf8a"]],
];

const port = 9400 + Math.floor(Math.random() * 400);
const child = spawn(
  browser,
  ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(path.join(tmpdir(), "mascot-"))}`, "about:blank"],
  { stdio: "ignore" },
);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
try {
  let page;
  for (let i = 0; i < 60 && !page; i++) {
    await sleep(150);
    page = await fetch(`http://127.0.0.1:${port}/json`)
      .then((r) => r.json())
      .then((tabs) => tabs.find((t) => t.type === "page"))
      .catch(() => null);
  }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve) => (ws.onopen = resolve));
  let id = 0;
  const waiting = new Map();
  ws.onmessage = (event) => {
    const message = JSON.parse(event.data);
    waiting.get(message.id)?.(message.result);
  };
  const send = (method, params) =>
    new Promise((resolve) => {
      waiting.set(++id, resolve);
      ws.send(JSON.stringify({ id, method, params }));
    });
  await send("Page.navigate", { url: pathToFileURL(path.join(here, "scene.html")).href });
  await sleep(700);
  mkdirSync(out, { recursive: true });
  for (const [name, ...args] of PIECES) {
    const expression = `render(${args.map((a) => JSON.stringify(a)).join(",")})`;
    const { result } = await send("Runtime.evaluate", { expression, returnByValue: true });
    if (!result?.value) throw new Error(`Couldn't render ${name}: ${result?.description ?? "no picture"}`);
    writeFileSync(path.join(out, `${name}.webp`), Buffer.from(result.value.split(",")[1], "base64"));
  }
  console.log(`${PIECES.length} pictures written to ${out}`);
} finally {
  child.kill();
}

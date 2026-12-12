import { spawn } from "node:child_process";
import { writeFileSync, mkdirSync } from "node:fs";
import WebSocket from "ws";
const out = process.env.CLAUDE_JOB_DIR + "/tmp";
const url = process.argv[2];
const chrome = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", "--remote-debugging-port=9333", `--user-data-dir=${out}/profile`, "--window-size=1600,1000", "--hide-scrollbars", "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let tabs;
for (let i = 0; i < 30; i++) { try { tabs = await (await fetch("http://127.0.0.1:9333/json")).json(); if (tabs.length) break; } catch {} await sleep(500); }
const ws = new WebSocket(tabs.find((t) => t.type === "page").webSocketDebuggerUrl);
await new Promise((r) => ws.on("open", r));
let id = 0; const pending = new Map();
ws.on("message", (m) => { const d = JSON.parse(m); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } });
const send = (method, params = {}) => new Promise((r) => { const n = ++id; pending.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
await send("Page.enable"); await send("Runtime.enable");
await send("Emulation.setDeviceMetricsOverride", { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
await send("Page.navigate", { url });
await sleep(Number(process.argv[3] ?? 12000));
const [zx, zy, zn] = (process.argv[4] ?? "").split(",").map(Number);
if (zn) { for (let i = 0; i < zn; i++) { await send("Input.dispatchMouseEvent", { type: "mouseWheel", x: zx, y: zy, deltaX: 0, deltaY: -60, modifiers: 2 }); await sleep(40); } await sleep(2500); }
const pan = (process.argv[5] ?? "").split(",").map(Number);
if (pan[2]) { for (let i = 0; i < pan[2]; i++) { await send("Input.dispatchMouseEvent", { type: "mouseWheel", x: 800, y: 600, deltaX: pan[0], deltaY: pan[1] }); await sleep(40); } await sleep(2000); }
const shot = await send("Page.captureScreenshot", { format: "png" });
writeFileSync(`${out}/canvas.png`, Buffer.from(shot.result.data, "base64"));
const title = await send("Runtime.evaluate", { expression: "document.title + ' | ' + location.href + ' | ' + document.body.innerText.slice(0,300)" });
console.log(title.result.result.value);
chrome.kill(); process.exit(0);

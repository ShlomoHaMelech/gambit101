// Local harness: runs the Pages Functions in Node 24 (fetch/Response built in).
import { onRequest as chesscom } from "../functions/api/chesscom.js";
import { onRequest as feedback } from "../functions/api/feedback.js";
import { onRequest as visit } from "../functions/api/visit.js";
import { readFileSync, statSync } from "node:fs";

let pass = 0, fail = 0;
function check(name, cond, extra = "") {
  if (cond) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name, extra); }
}
const ctx = (req, env = {}) => ({ request: req, env, waitUntil: (p) => p });

// chesscom: invalid username
let r = await chesscom(ctx(new Request("https://gambit101.com/api/chesscom?username=!!")));
check("chesscom invalid username 400", r.status === 400, r.status);
// chesscom: OPTIONS + CORS
r = await chesscom(ctx(new Request("https://gambit101.com/api/chesscom", { method: "OPTIONS" })));
check("chesscom OPTIONS 204 CORS", r.status === 204 && r.headers.get("access-control-allow-origin") === "*");
// chesscom: live games for Solomon
r = await chesscom(ctx(new Request("https://gambit101.com/api/chesscom?username=Shlomo_Ha_Melech")));
let d = await r.json();
check("chesscom live 200 ok", r.status === 200 && d.ok === true, r.status);
check("chesscom games present newest-first", Array.isArray(d.games) && d.games.length > 0 &&
  d.games[0].date >= (d.games[1]?.date || 0), JSON.stringify(d.games?.[0]?.white));
console.log("  newest:", d.games?.[0]?.white, "vs", d.games?.[0]?.black,
  new Date(d.games?.[0]?.date).toISOString());
check("chesscom no-store", r.headers.get("cache-control") === "no-store");

// feedback
r = await feedback(ctx(new Request("https://gambit101.com/api/feedback")));
check("feedback GET 405", r.status === 405);
r = await feedback(ctx(new Request("https://gambit101.com/api/feedback", {
  method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ category: "idea", message: "test", view: "home", submittedAt: new Date().toISOString() })
})));
check("feedback POST 200 ok", r.status === 200 && (await r.json()).ok === true);
r = await feedback(ctx(new Request("https://gambit101.com/api/feedback", {
  method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ category: "other", message: "  " })
})));
check("feedback empty 400", r.status === 400);
// feedback KV path
let stored = {};
const kv = { put: async (k, v) => { stored[k] = v; } };
r = await feedback(ctx(new Request("https://gambit101.com/api/feedback", {
  method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ category: "bug", message: "kv test", lesson: { id: "x", name: "X", mode: "Learn" }, view: "lesson" })
}), { GAMBIT_KV: kv }));
await new Promise((res) => setTimeout(res, 50));
check("feedback KV stored, no IP field", Object.keys(stored).length === 1 &&
  !/ip|user-agent/i.test(Object.values(stored)[0]));

// visit
r = await visit(ctx(new Request("https://gambit101.com/api/visit")));
check("visit GET 405", r.status === 405);
r = await visit(ctx(new Request("https://gambit101.com/api/visit", {
  method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ device: "test-device", type: "mobile", lang: "en", path: "/" })
})));
check("visit POST 200 ok", r.status === 200 && (await r.json()).ok === true);

// static bundle sanity
const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
check("index is Gambit101, vercel only as own-host proxy check", html.includes("Gambit101") && (html.match(/gambit101\.vercel\.app/g)||[]).length===1 && html.includes("https://gambit101.com/assets/og-image.png?v=18"));
check("index under Pages 25MB file limit", statSync(new URL("../public/index.html", import.meta.url)).size < 25_000_000);
check("wasm present", statSync(new URL("../public/assets/engine/stockfish-19-lite-single.wasm", import.meta.url)).size > 1_000_000);

console.log(`\n${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);

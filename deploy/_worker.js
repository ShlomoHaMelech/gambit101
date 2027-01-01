// Gambit101 Pages Worker (advanced mode, direct-upload deploys).
// Generated from functions/api/*.js — keep in sync; _routes.json limits
// worker invocation to /api/* so static assets, _headers and _redirects
// are served by Pages directly. Git-integration deploys use functions/
// instead and do not need this file.
// Cloudflare Pages Function: Chess.com recent-games proxy.
// Port of the Vercel api/chesscom.js. Public read-only data:
// CORS-open (Muse app preview is a different origin), never cached,
// so a just-finished game appears on the next refresh.
function parseGames(data, limit) {
  var games = ((data && data.games) || []).slice();
  games.sort(function (a, b) { return (b.end_time || 0) - (a.end_time || 0); });
  var seen = {};
  games = games.filter(function (g) {
    if (!g.pgn) return false;
    var key = g.url || ((g.end_time || 0) + "|" +
      ((g.white && g.white.username) || "") + "|" +
      ((g.black && g.black.username) || ""));
    if (seen[key]) return false;
    seen[key] = 1;
    return true;
  });
  return games.slice(0, limit || 20)
    .map(function (g) {
      var opening = "";
      var m = /\[ECOUrl "([^"]+)"\]/.exec(g.pgn || "");
      if (m) opening = decodeURIComponent(m[1].split("/").pop() || "")
        .replace(/-/g, " ");
      var tc = g.time_control || "";
      if (/^\d+$/.test(tc)) tc = Math.round(parseInt(tc, 10) / 60) + " min";
      else if (/^\d+\+\d+$/.test(tc)) {
        var p = tc.split("+");
        tc = Math.round(parseInt(p[0], 10) / 60) + "+" + p[1];
      }
      return {
        source: "chesscom", pgn: g.pgn,
        white: (g.white && g.white.username) || "White",
        black: (g.black && g.black.username) || "Black",
        whiteRating: (g.white && g.white.rating) || null,
        blackRating: (g.black && g.black.rating) || null,
        result: g.white && g.white.result === "win" ? "1-0"
          : g.black && g.black.result === "win" ? "0-1" : "1/2-1/2",
        timeControl: (g.time_class ? g.time_class + " " : "") + tc,
        opening: opening, openingPly: null,
        date: (g.end_time || 0) * 1000, url: g.url || ""
      };
    });
}

async function upstream(url) {
  var bust = url + (url.indexOf("?") >= 0 ? "&" : "?") + "_=" + Date.now();
  return fetch(bust, {
    headers: {
      "User-Agent": "Gambit101/1.0 (https://gambit101.com)",
      "Accept": "application/json",
      "Cache-Control": "no-cache",
      "Pragma": "no-cache"
    },
    cf: { cacheTtl: 0, cacheEverything: false }
  });
}

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status: status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Cache-Control": "no-store"
    }
  });
}

async function chesscomOnRequest(context) {
  var req = context.request;
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, OPTIONS",
        "Cache-Control": "no-store"
      }
    });
  }
  if (req.method !== "GET") return json(405, { ok: false, error: "method not allowed" });
  var user = (new URL(req.url).searchParams.get("username") || "").trim();
  if (!/^[A-Za-z0-9_-]{2,30}$/.test(user)) {
    return json(400, { ok: false, error: "invalid username" });
  }
  try {
    var base = "https://api.chess.com/pub/player/" +
      encodeURIComponent(user.toLowerCase());
    var ar = await upstream(base + "/games/archives");
    if (ar.status === 404) return json(404, { ok: false, error: "username not found" });
    if (!ar.ok) throw new Error("archives " + ar.status);
    var archives = ((await ar.json()) || {}).archives || [];
    if (!archives.length) return json(200, { ok: true, games: [] });
    /* Last 20: newest month first, walk back at most three
       months until 20 games are collected. */
    var collected = [];
    var months = archives.slice(-3).reverse();
    for (var i = 0; i < months.length && collected.length < 20; i++) {
      var mr = await upstream(months[i]);
      if (!mr.ok) {
        if (collected.length) break;
        throw new Error("month " + mr.status);
      }
      collected = collected.concat(((await mr.json()) || {}).games || []);
    }
    return json(200, { ok: true, games: parseGames({ games: collected }, 20) });
  } catch (e) {
    return json(502, { ok: false, error: "upstream failed" });
  }
}

// Cloudflare Pages Function: feedback intake.
// Reconstructed from the live Vercel endpoint's behavior
// (POST JSON -> 200 {"ok":true}; GET -> 405) and the client payload:
// {category, message (<=2000), lesson:{id,name,mode}|null, view, submittedAt}
// On Vercel the function only logged; a collector read the logs.
// Here: structured console.log (Workers Logs) plus optional KV storage
// when a GAMBIT_KV namespace is bound (see CUTOVER.md). No IP, no
// cookies, no user-agent are stored.
var CATEGORIES = ["bug", "wrong-move", "idea", "other"];

function feedbackJson(status, body) {
  return new Response(JSON.stringify(body), {
    status: status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
  });
}

async function feedbackOnRequest(context) {
  var req = context.request;
  if (req.method !== "POST") return feedbackJson(405, { ok: false, error: "method not allowed" });
  var body;
  try { body = await req.json(); } catch (e) {
    return feedbackJson(400, { ok: false, error: "invalid json" });
  }
  // Honeypot: a field only a bot would fill. Pretend success, store nothing.
  if (body && body.website) return feedbackJson(200, { ok: true });
  var message = String((body && body.message) || "").trim().slice(0, 2000);
  if (!message) return feedbackJson(400, { ok: false, error: "empty message" });
  var entry = {
    kind: "feedback",
    category: CATEGORIES.indexOf(body.category) >= 0 ? body.category : "other",
    message: message,
    lesson: body.lesson && typeof body.lesson === "object" ? {
      id: String(body.lesson.id || "").slice(0, 80),
      name: String(body.lesson.name || "").slice(0, 120),
      mode: String(body.lesson.mode || "").slice(0, 40)
    } : null,
    view: String(body.view || "").slice(0, 40),
    submittedAt: String(body.submittedAt || "").slice(0, 40),
    receivedAt: new Date().toISOString()
  };
  console.log(JSON.stringify(entry));
  if (context.env && context.env.GAMBIT_KV) {
    var key = "feedback:" + entry.receivedAt + ":" +
      Math.random().toString(36).slice(2, 10);
    context.waitUntil(context.env.GAMBIT_KV.put(key, JSON.stringify(entry)));
  }
  return feedbackJson(200, { ok: true });
}

// Cloudflare Pages Function: anonymous visit counting.
// Reconstructed from the live Vercel endpoint's behavior
// (POST JSON -> 200 {"ok":true}; GET -> 405) and the client payload:
// {device (random id), type, lang, path}. Privacy preserved: no IP,
// no cookies, no user-agent, no fingerprinting. Structured log plus
// optional GAMBIT_KV storage (see CUTOVER.md).
function visitJson(status, body) {
  return new Response(JSON.stringify(body), {
    status: status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
  });
}

async function visitOnRequest(context) {
  var req = context.request;
  if (req.method !== "POST") return visitJson(405, { ok: false, error: "method not allowed" });
  var body;
  try { body = await req.json(); } catch (e) {
    return visitJson(400, { ok: false, error: "invalid json" });
  }
  var entry = {
    kind: "visit",
    device: String((body && body.device) || "").slice(0, 64),
    type: ["mobile", "tablet", "desktop"].indexOf(body && body.type) >= 0
      ? body.type : "unknown",
    lang: String((body && body.lang) || "").slice(0, 8),
    path: String((body && body.path) || "/").slice(0, 200),
    receivedAt: new Date().toISOString()
  };
  if (!entry.device) return visitJson(400, { ok: false, error: "missing device" });
  console.log(JSON.stringify(entry));
  if (context.env && context.env.GAMBIT_KV) {
    var key = "visit:" + entry.receivedAt + ":" +
      Math.random().toString(36).slice(2, 10);
    context.waitUntil(context.env.GAMBIT_KV.put(key, JSON.stringify(entry)));
  }
  return visitJson(200, { ok: true });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const context = { request, env, waitUntil: (p) => ctx.waitUntil(p) };
    if (url.pathname === "/api/chesscom") return chesscomOnRequest(context);
    if (url.pathname === "/api/feedback") return feedbackOnRequest(context);
    if (url.pathname === "/api/visit") return visitOnRequest(context);
    return env.ASSETS.fetch(request);
  }
};

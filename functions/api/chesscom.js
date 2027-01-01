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

export async function onRequest(context) {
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

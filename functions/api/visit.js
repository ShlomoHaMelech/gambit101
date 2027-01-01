// Cloudflare Pages Function: anonymous visit counting.
// Reconstructed from the live Vercel endpoint's behavior
// (POST JSON -> 200 {"ok":true}; GET -> 405) and the client payload:
// {device (random id), type, lang, path}. Privacy preserved: no IP,
// no cookies, no user-agent, no fingerprinting. Structured log plus
// optional GAMBIT_KV storage (see CUTOVER.md).
function json(status, body) {
  return new Response(JSON.stringify(body), {
    status: status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
  });
}

export async function onRequest(context) {
  var req = context.request;
  if (req.method !== "POST") return json(405, { ok: false, error: "method not allowed" });
  var body;
  try { body = await req.json(); } catch (e) {
    return json(400, { ok: false, error: "invalid json" });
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
  if (!entry.device) return json(400, { ok: false, error: "missing device" });
  console.log(JSON.stringify(entry));
  if (context.env && context.env.GAMBIT_KV) {
    var key = "visit:" + entry.receivedAt + ":" +
      Math.random().toString(36).slice(2, 10);
    context.waitUntil(context.env.GAMBIT_KV.put(key, JSON.stringify(entry)));
  }
  return json(200, { ok: true });
}

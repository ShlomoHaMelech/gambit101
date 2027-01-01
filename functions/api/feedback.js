// Cloudflare Pages Function: feedback intake.
// Reconstructed from the live Vercel endpoint's behavior
// (POST JSON -> 200 {"ok":true}; GET -> 405) and the client payload:
// {category, message (<=2000), lesson:{id,name,mode}|null, view, submittedAt}
// On Vercel the function only logged; a collector read the logs.
// Here: structured console.log (Workers Logs) plus optional KV storage
// when a GAMBIT_KV namespace is bound (see CUTOVER.md). No IP, no
// cookies, no user-agent are stored.
var CATEGORIES = ["bug", "wrong-move", "idea", "other"];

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
  // Honeypot: a field only a bot would fill. Pretend success, store nothing.
  if (body && body.website) return json(200, { ok: true });
  var message = String((body && body.message) || "").trim().slice(0, 2000);
  if (!message) return json(400, { ok: false, error: "empty message" });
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
  return json(200, { ok: true });
}

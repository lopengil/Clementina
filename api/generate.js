// Clementina — AI endpoint (Vercel serverless function, CommonJS, no build step).
//
// The browser never sees your Anthropic key: it sends the prompt here, this
// function verifies the caller is a signed-in household member (so the key
// can't be abused by strangers who find the URL), then calls Anthropic with
// the key from the server environment and returns the text.

const ANTHROPIC_URL = "https://api.anthropic.com/v1/messages";

function readJson(req) {
  return new Promise((resolve) => {
    if (req.body && typeof req.body === "object") return resolve(req.body);
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => { try { resolve(JSON.parse(raw || "{}")); } catch (e) { resolve({}); } });
    req.on("error", () => resolve({}));
  });
}

// Confirm the Supabase access token belongs to a real signed-in user.
async function verifyUser(token) {
  const url = process.env.SUPABASE_URL, anon = process.env.SUPABASE_ANON_KEY;
  if (!url || !anon) return { ok: false, status: 500, msg: "Server missing SUPABASE_URL / SUPABASE_ANON_KEY" };
  if (!token) return { ok: false, status: 401, msg: "Please sign in." };
  try {
    const r = await fetch(url.replace(/\/$/, "") + "/auth/v1/user", {
      headers: { apikey: anon, Authorization: "Bearer " + token },
    });
    if (!r.ok) return { ok: false, status: 401, msg: "Your session expired. Sign in again." };
    return { ok: true };
  } catch (e) {
    return { ok: false, status: 502, msg: "Could not verify your session." };
  }
}

module.exports = async (req, res) => {
  if (req.method !== "POST") { res.status(405).json({ error: "Use POST" }); return; }

  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) { res.status(500).json({ error: "Server is missing ANTHROPIC_API_KEY. Add it in Vercel project settings." }); return; }

  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  const auth = await verifyUser(token);
  if (!auth.ok) { res.status(auth.status).json({ error: auth.msg }); return; }

  const body = await readJson(req);
  const messages = Array.isArray(body.messages) ? body.messages : null;
  if (!messages || !messages.length) { res.status(400).json({ error: "No messages" }); return; }

  // The server decides the model, so cost stays controlled regardless of the client.
  const model = process.env.ANTHROPIC_MODEL || "claude-haiku-4-5";
  const max_tokens = Math.min(Math.max(parseInt(body.max_tokens, 10) || 2000, 256), 8192);

  const payload = { model, max_tokens, messages };
  if (typeof body.system === "string" && body.system.trim()) payload.system = body.system.trim();

  try {
    const r = await fetch(ANTHROPIC_URL, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify(payload),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) {
      const code = (data && data.error && data.error.type) || "api_error";
      const msg = (data && data.error && data.error.message) || ("Anthropic error " + r.status);
      res.status(r.status === 429 ? 429 : 502).json({ error: msg, code });
      return;
    }
    const text = Array.isArray(data.content)
      ? data.content.filter((b) => b.type === "text").map((b) => b.text).join("")
      : "";
    res.status(200).json({ text, model, stop_reason: data.stop_reason || null });
  } catch (e) {
    res.status(502).json({ error: "Could not reach the AI service. Try again." });
  }
};

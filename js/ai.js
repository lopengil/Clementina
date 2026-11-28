// Talks to /api/generate (our serverless function). Builds Anthropic-style
// messages, sends the signed-in user's token, and parses the JSON reply.

import { store } from "./store.js";

function parseLoose(text) {
  if (typeof text !== "string") throw mk("invalid_json", "No text");
  let t = text.trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) t = fence[1].trim();
  try { return JSON.parse(t); } catch (e) {}
  const s = t.search(/[[{]/);
  const e = Math.max(t.lastIndexOf("]"), t.lastIndexOf("}"));
  if (s >= 0 && e > s) { try { return JSON.parse(t.slice(s, e + 1)); } catch (err) {} }
  throw mk("invalid_json", "Could not parse JSON");
}
function mk(code, message) { return { code, message }; }

// Shrink and encode an image File to a base64 JPEG block for the API.
export async function imageBlock(file) {
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 1300 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    const dataUrl = c.toDataURL("image/jpeg", 0.82);
    return { type: "image", source: { type: "base64", media_type: "image/jpeg", data: dataUrl.split(",")[1] } };
  } catch (e) {
    return null;
  }
}

// opts: { prompt, images?: imageBlock[], system?, max_tokens?, signal? }
export async function generateJson(opts) {
  const token = await store.accessToken();
  if (!token) throw mk("not_signed_in", "Sign in to use the AI.");
  const content = [];
  for (const im of (opts.images || [])) if (im) content.push(im);
  content.push({ type: "text", text: opts.prompt });
  let res;
  try {
    res = await fetch("/api/generate", {
      method: "POST",
      headers: { "content-type": "application/json", Authorization: "Bearer " + token },
      body: JSON.stringify({ messages: [{ role: "user", content }], system: opts.system, max_tokens: opts.max_tokens || 2200 }),
      signal: opts.signal,
    });
  } catch (e) {
    if (e && e.name === "AbortError") throw mk("cancelled", "Cancelled");
    throw mk("network", "Could not reach the server.");
  }
  let data = {};
  try { data = await res.json(); } catch (e) {}
  if (!res.ok) {
    const code = res.status === 401 ? "not_signed_in" : res.status === 429 ? "rate_limited" : (data.code || "server_error");
    throw mk(code, data.error || ("Error " + res.status));
  }
  if (data.stop_reason === "max_tokens") {
    try { return parseLoose(data.text); } catch (e) { throw mk("too_long", "The answer was cut off. Ask for less."); }
  }
  return parseLoose(data.text);
}

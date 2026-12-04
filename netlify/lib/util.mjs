// Small shared helpers: env vars, JSON replies, visitor hashing,
// storage (Netlify Blobs) and a simple rate limiter.
import { getStore } from "@netlify/blobs";
import Anthropic from "@anthropic-ai/sdk";
import crypto from "node:crypto";

export const env = (name) => (globalThis.Netlify?.env?.get?.(name)) ?? process.env[name];

export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" },
  });
}

export const clientIp = (req, context) => context?.ip || req.headers.get("x-nf-client-connection-ip") || "unknown";
export const sha256 = (s) => crypto.createHash("sha256").update(String(s)).digest("hex");

// One private store for everything: search/<id> (results), search-cache/<hash>, rl/<key>
export const db = () => getStore({ name: "newscope", consistency: "strong" });

export async function rateLimit(key, limit, windowSec) {
  const s = db();
  const win = Math.floor(Date.now() / 1000 / windowSec);
  const k = `rl/${key}/${win}`;
  const n = ((await s.get(k, { type: "json" })) || 0) + 1;
  await s.setJSON(k, n);
  s.delete(`rl/${key}/${win - 1}`).catch(() => {});
  return { ok: n <= limit, retryAfter: windowSec - (Math.floor(Date.now() / 1000) % windowSec) };
}

// Claude client. With your own key (sk-ant-...) always talk to Anthropic directly,
// even if Netlify's AI Gateway set ANTHROPIC_BASE_URL for the project.
export function claude() {
  const key = (env("ANTHROPIC_API_KEY") || "").trim();
  const opts = { apiKey: key, maxRetries: 3, timeout: 240000 };
  if (key.startsWith("sk-ant-")) opts.baseURL = "https://api.anthropic.com";
  return new Anthropic(opts);
}

// Turn an API error into a plain sentence the site owner can act on.
export function explainError(err) {
  const status = err?.status, msg = String(err?.error?.error?.message || err?.message || err || "");
  if (status === 401) return "The Anthropic API key is wrong or was deleted. Create a new key and put it in Netlify (ANTHROPIC_API_KEY).";
  if (status === 403) return "This Anthropic API key isn't allowed to do this. Check the key's workspace in the Anthropic Console.";
  if (/credit balance|billing|purchase credits/i.test(msg)) return "Your Anthropic account has no credit. Add credit in the Anthropic Console (Billing).";
  if (status === 404 || /model/i.test(msg) && status === 400) return "The AI model isn't available on this API key (" + msg.slice(0, 120) + ").";
  if (status === 429) return "The Anthropic API is rate limiting this key. Wait a minute and try again.";
  if (status === 529 || status >= 500) return "The Anthropic API is busy right now. Try again in a minute.";
  if (/timed? ?out|abort/i.test(msg)) return "The AI took too long to answer. Try again.";
  return "AI error" + (status ? " " + status : "") + ": " + msg.slice(0, 160);
}

// Keep the last problem (no secrets) so /api/status can show it.
export async function logProblem(where, text) {
  try { await db().setJSON("status/last-problem", { where, text: String(text).slice(0, 300), at: new Date().toISOString() }); } catch {}
}

// Links NewScope showed to visitors: only these can be opened in the reader (/api/read).
export async function markReadable(urls) {
  const s = db();
  await Promise.all([...new Set(urls.filter(Boolean))].map((u) => s.set(`readable/${sha256(u)}`, "1").catch(() => {})));
}

// Start the background feed builder for these sections, with a one-time token.
export async function startBuild(base, cats, first) {
  const token = crypto.randomBytes(24).toString("hex");
  await db().setJSON("feed/token", { token, at: Date.now(), cats, first });
  const r = await fetch(base + "/api/feed-build", { method: "POST", headers: { "x-feed-token": token } });
  return r.status;
}

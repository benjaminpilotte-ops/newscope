// Small shared helpers: env vars, JSON replies, visitor hashing,
// storage (Netlify Blobs) and a simple rate limiter.
import { getStore } from "@netlify/blobs";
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

// GET /api/feed  ->  the latest verified "Right now" feed (public, cached 5 min)
import { db } from "../lib/util.mjs";

export default async () => {
  try {
    const feed = (await db().get("feed/current", { type: "json" })) || { updatedAt: null, checked: 0, published: 0, categories: {} };
    return new Response(JSON.stringify(feed), {
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=300", "x-content-type-options": "nosniff" },
    });
  } catch (e) {
    console.error("feed failed:", e && e.stack || e);
    return new Response(JSON.stringify({ error: "server" }), { status: 500, headers: { "content-type": "application/json" } });
  }
};
export const config = { path: "/api/feed", method: "GET" };

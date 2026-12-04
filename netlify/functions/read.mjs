// GET /api/read?u=<url>  ->  the article as plain text blocks, so it can be read on NewScope.
// Only pages that NewScope itself showed (search results, feed, daily) can be opened.
import { json, db, sha256, rateLimit, clientIp } from "../lib/util.mjs";
import { fetchPage, extract } from "../lib/reader.mjs";

const CACHE_MS = 6 * 60 * 60 * 1000;

async function allowed(url) {
  if (await db().get(`readable/${sha256(url)}`)) return true;
  const feed = await db().get("feed/current", { type: "json" });
  return Object.values(feed?.categories || {}).some((list) => list.some((it) => it.url === url));
}

export default async (req, context) => {
  const url = String(new URL(req.url).searchParams.get("u") || "").slice(0, 800);
  if (!/^https?:\/\//.test(url)) return json({ error: "bad-url" }, 400);
  try {
    if (!(await allowed(url))) return json({ error: "not-allowed", url }, 403);
    const key = `read-cache/${sha256(url)}`;
    const cached = await db().get(key, { type: "json" });
    if (cached && Date.now() - cached.at < CACHE_MS) return json(cached.page);

    const rl = await rateLimit("read-" + sha256(clientIp(req, context)).slice(0, 16), 60, 3600);
    if (!rl.ok) return json({ error: "too-many", url }, 429);

    let page;
    try {
      const { html, finalUrl } = await fetchPage(url);
      page = { ...extract(html, finalUrl), url };
    } catch (e) {
      console.log("read: could not open", url, String(e?.message || e));
      page = { url, blocks: [], error: "unreadable" };
    }
    await db().setJSON(key, { at: Date.now(), page });
    return json(page);
  } catch (e) {
    console.error("read failed:", e && e.stack || e);
    return json({ error: "server", url }, 500);
  }
};
export const config = { path: "/api/read", method: "GET" };

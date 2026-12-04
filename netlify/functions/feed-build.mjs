// POST /api/feed-build  (background, up to 15 min per call)
// Rebuilds the "Right now" feed in a chain of small batches: each call builds a
// few sections one after the other, then starts the next call for the rest.
// Only feed-cron (or the previous batch) can start it: they leave a one-time
// token in storage, together with the list of sections to build.
import { db, env, startBuild } from "../lib/util.mjs";
import { buildFeed, FEED_CATS } from "../lib/feed.mjs";

const BATCH = 3;

export default async (req) => {
  if (req.method !== "POST") return;
  const token = req.headers.get("x-feed-token") || "";
  const saved = await db().get("feed/token", { type: "json" });
  if (!saved || !token || saved.token !== token || Date.now() - saved.at > 10 * 60 * 1000) return;
  await db().delete("feed/token");
  if (!env("ANTHROPIC_API_KEY")) { console.error("feed-build: ANTHROPIC_API_KEY missing"); return; }

  const all = Object.keys(FEED_CATS);
  const cats = (Array.isArray(saved.cats) ? saved.cats : all).filter((c) => all.includes(c));
  const first = saved.first !== false;
  if (first) {
    const lock = await db().get("feed/lock", { type: "json" });
    if (lock && Date.now() - lock.at < 20 * 60 * 1000) { console.log("feed: a build is already running"); return; }
  }
  await db().setJSON("feed/lock", { at: Date.now() });

  const now = cats.slice(0, BATCH), rest = cats.slice(BATCH);
  try {
    await buildFeed((m) => console.log("feed:", m), { cats: now, first, last: !rest.length });
    console.log(`feed: batch done (${now.join(", ")})` + (rest.length ? `, next: ${rest.join(", ")}` : ", all sections done"));
  } catch (e) {
    console.error("feed-build failed:", e && e.stack || e);
  }
  if (rest.length) {
    const base = env("URL") || new URL(req.url).origin;
    try { console.log("feed: started next batch, status", await startBuild(base, rest, false)); return; }
    catch (e) { console.error("feed: could not start next batch:", e?.message || e); }
  }
  await db().delete("feed/lock");
};
export const config = { path: "/api/feed-build", background: true };

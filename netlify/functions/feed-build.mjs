// POST /api/feed-build  (background, up to 15 min)
// Rebuilds the "Right now" feed. Only the scheduled feed-cron function can start it:
// it leaves a one-time token in storage and sends it here.
import { db, env } from "../lib/util.mjs";
import { buildFeed } from "../lib/feed.mjs";

export default async (req) => {
  if (req.method !== "POST") return;
  const token = req.headers.get("x-feed-token") || "";
  const saved = await db().get("feed/token", { type: "json" });
  if (!saved || !token || saved.token !== token || Date.now() - saved.at > 10 * 60 * 1000) return;
  await db().delete("feed/token");
  if (!env("ANTHROPIC_API_KEY")) { console.error("feed-build: ANTHROPIC_API_KEY missing"); return; }

  const lock = await db().get("feed/lock", { type: "json" });
  if (lock && Date.now() - lock.at < 14 * 60 * 1000) return; // a build is already running
  await db().setJSON("feed/lock", { at: Date.now() });
  try {
    const feed = await buildFeed((m) => console.log("feed:", m));
    console.log(`feed: done, ${feed.published} items published from ${feed.checked} checked`);
  } catch (e) {
    console.error("feed-build failed:", e && e.stack || e);
  } finally {
    await db().delete("feed/lock");
  }
};
export const config = { path: "/api/feed-build", background: true };

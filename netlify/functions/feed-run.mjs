// POST /api/feed-run  (header x-run-key: <FEED_RUN_KEY>)  ->  start the feed update now.
// Same as "Run now" on feed-cron in Netlify, for when that button is hard to reach.
// FEED_RUN_KEY is a long random secret set in Netlify's environment variables.
import crypto from "node:crypto";
import { env, json, startBuild } from "../lib/util.mjs";
import { FEED_CATS } from "../lib/feed.mjs";

export default async (req) => {
  const want = env("FEED_RUN_KEY") || "", got = req.headers.get("x-run-key") || "";
  const ok = want.length >= 32 && got.length === want.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want));
  if (!ok) return json({ error: "forbidden" }, 403);
  const base = env("URL") || new URL(req.url).origin;
  const status = await startBuild(base, Object.keys(FEED_CATS), true);
  return json({ started: status === 202, status });
};
export const config = { path: "/api/feed-run", method: "POST" };

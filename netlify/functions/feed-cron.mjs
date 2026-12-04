// Scheduled: refreshes the "Right now" feed twice a day (05:00 and 17:00 UTC).
// Scheduled functions may only run 30 s, so this just starts the background
// builder (feed-build), which builds every section in a chain of small batches.
// You can also start it any time from Netlify: Logs & metrics → Functions → feed-cron → Run now.
import { env, startBuild } from "../lib/util.mjs";
import { FEED_CATS } from "../lib/feed.mjs";

export default async (req) => {
  const base = env("URL") || new URL(req.url).origin;
  console.log("feed-cron: started builder, status", await startBuild(base, Object.keys(FEED_CATS), true));
  return new Response("ok");
};
export const config = { schedule: "0 5,17 * * *" };

// Scheduled: refreshes the "Right now" feed twice a day (05:00 and 17:00 UTC).
// Scheduled functions may only run 30 s, so this just starts the background
// builder (feed-build) with a one-time token. Change the times in `schedule` below.
// You can also start it any time from Netlify: Logs & metrics → Functions → feed-cron → Run now.
import crypto from "node:crypto";
import { db, env } from "../lib/util.mjs";

export default async (req) => {
  const token = crypto.randomBytes(24).toString("hex");
  await db().setJSON("feed/token", { token, at: Date.now() });
  const base = env("URL") || new URL(req.url).origin;
  const r = await fetch(base + "/api/feed-build", { method: "POST", headers: { "x-feed-token": token } });
  console.log("feed-cron: started builder, status", r.status);
  return new Response("ok");
};
export const config = { schedule: "0 5,17 * * *" };

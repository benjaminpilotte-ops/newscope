// GET /api/status -> is everything set up? (no secrets are shown)
// Open https://<your-site>/api/status to see why something doesn't work.
import { db, env, json } from "../lib/util.mjs";

export default async () => {
  const key = (env("ANTHROPIC_API_KEY") || "").trim();
  const out = {
    apiKey: !key ? "MISSING: add ANTHROPIC_API_KEY in Netlify, then redeploy"
      : key.startsWith("sk-ant-") ? "set (your own Anthropic key)" : "set (not an sk-ant- key: Netlify AI Gateway or a wrong value)",
    model: env("CLAUDE_MODEL") || "claude-sonnet-5-5",
  };
  try {
    const s = db();
    const [feed, report, problem] = await Promise.all([
      s.get("feed/current", { type: "json" }), s.get("feed/report", { type: "json" }), s.get("status/last-problem", { type: "json" }),
    ]);
    out.feed = feed?.updatedAt ? `${feed.published} items, updated ${feed.updatedAt}` : "EMPTY: run feed-cron (Netlify → Logs → Functions → feed-cron → Run now)";
    if (report) out.lastFeedRun = { started: report.startedAt, finished: report.finishedAt || "still running or crashed",
      categories: Object.fromEntries(Object.entries(report.categories || {}).map(([k, v]) => [k, v.error ? "ERROR: " + v.error : `${v.found} found, ${v.published} published`])) };
    out.lastProblem = problem || "none";
  } catch (e) { out.storage = "ERROR: " + String(e?.message || e).slice(0, 200); }
  return json(out);
};
export const config = { path: "/api/status", method: "GET" };

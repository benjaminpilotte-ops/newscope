// GET /api/daily?date=YYYY-MM-DD  ->  "What's new today": the day's brief and highlights
// (the newest day when no date is given) plus the list of days that can be opened.
import { db } from "../lib/util.mjs";

const json = (data, status = 200, maxAge = 300) => new Response(JSON.stringify(data), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": `public, max-age=${maxAge}`, "x-content-type-options": "nosniff" },
});

export default async (req) => {
  try {
    const index = (await db().get("daily/index", { type: "json" })) || { dates: [] };
    const asked = new URL(req.url).searchParams.get("date") || "";
    const date = /^\d{4}-\d{2}-\d{2}$/.test(asked) && index.dates.includes(asked) ? asked : index.dates[0];
    if (!date) return json({ date: null, dates: [], items: [], brief: "" }, 200, 60);
    const day = (await db().get(`daily/${date}`, { type: "json" })) || { date, items: [], brief: "" };
    return json({ ...day, dates: index.dates });
  } catch (e) {
    console.error("daily failed:", e && e.stack || e);
    return json({ error: "server" }, 500, 0);
  }
};
export const config = { path: "/api/daily", method: "GET" };

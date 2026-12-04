// GET /api/search-result?id=…  ->  progress / result of a public AI search
import { json, db } from "../lib/util.mjs";

export default async (req) => {
  try {
    const id = new URL(req.url).searchParams.get("id") || "";
    if (!/^[a-f0-9-]{36}$/.test(id)) return json({ error: "bad-id" }, 400);
    const job = await db().get(`search/${id}`, { type: "json" });
    return json(job || { status: "queued" });
  } catch (e) {
    console.error("search-result failed:", e && e.stack || e);
    return json({ status: "error", error: "Server error" }, 500);
  }
};
export const config = { path: "/api/search-result", method: "GET" };

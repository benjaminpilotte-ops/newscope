// Checks how accurate story dates are: compares the date each news feed gives with the
// date printed on the story's own page. Changes nothing; prints a report.
import fs from "node:fs";
import { pageTimes } from "./reader.mjs";
const src = fs.readFileSync(new URL("./build-news.mjs", import.meta.url), "utf8");
const grab = (name, close) => { const a = src.indexOf("const " + name), b = src.indexOf(close, a) + close.length - 1; return eval("(" + src.slice(src.indexOf("=", a) + 1, b) + ")"); };
const FEEDS = grab("FEEDS", "\n};"), BIG = grab("BIG_STORES", "\n];");
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const dec = (s) => String(s || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&amp;/g, "&").trim();
const tag = (bl, names) => { for (const n of names) { const m = bl.match(new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)</${n}>`, "i")); if (m && m[1].trim()) return dec(m[1]); } return ""; };
const get = async (u, ms = 15000) => { const r = await fetch(u, { headers: { "user-agent": UA }, redirect: "follow", signal: AbortSignal.timeout(ms) }); if (!r.ok) throw new Error("HTTP " + r.status); return r.text(); };
async function pool(list, n, fn) { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < list.length) { const k = i++; try { await fn(list[k]); } catch {} } })); }
const now = Date.now(), H = 36e5;
const fmt = (ms) => { const a = Math.abs(ms) / 6e4; return (ms < 0 ? "-" : "+") + (a < 120 ? Math.round(a) + "m" : a < 2880 ? Math.round(a / 60) + "h" : Math.round(a / 1440) + "d"); };
// the published time a page states about itself
function oldPageTimes(html) {
  const head = html.slice(0, 600000), out = {};
  const meta = (re) => { const m = head.match(re); return m ? Date.parse(m[1]) : 0; };
  out.pub = meta(/<meta[^>]+(?:property|name|itemprop)=["'](?:article:published_time|og:published_time|datePublished|pubdate|publish-date|parsely-pub-date|sailthru\.date|dc\.date)["'][^>]*content=["']([^"']+)/i)
    || meta(/<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name|itemprop)=["'](?:article:published_time|og:published_time|datePublished|pubdate|parsely-pub-date)["']/i)
    || meta(/"datePublished"\s*:\s*"([^"]+)"/i) || meta(/<time[^>]+datetime=["']([^"']+)["'][^>]*(?:pubdate|published)/i);
  out.mod = meta(/<meta[^>]+(?:property|name|itemprop)=["'](?:article:modified_time|og:updated_time|dateModified)["'][^>]*content=["']([^"']+)/i) || meta(/"dateModified"\s*:\s*"([^"]+)"/i);
  return out;
}
const feedRows = [], items = [], feedItems = [];
const jobs = Object.entries(FEEDS).flatMap(([c, l]) => l.map(([s, u]) => ({ c, s, u, bing: false })))
  .concat(BIG.map(([name, q, c = "store"]) => ({ c, s: "Bing: " + q, u: `https://www.bing.com/news/search?q=${encodeURIComponent(q)}&format=rss&cc=CA&setlang=en-CA&qft=sortbydate%3d%221%22`, bing: true })));
await pool(jobs, 8, async (j) => {
  let x; try { x = await get(j.u); } catch (e) { feedRows.push(`${j.s}: FAIL ${e.message}`); return; }
  const bl = x.match(/<item[\s>][\s\S]*?<\/item>/gi) || x.match(/<entry[\s>][\s\S]*?<\/entry>/gi) || [];
  const st = { n: bl.length, bad: 0, fut: 0, noTz: 0, old: 0, fmts: new Set(), pubVsUpd: [] };
  bl.forEach((b, k) => {
    const raw = tag(b, ["pubDate", "published", "updated", "dc:date"]), t = Date.parse(raw);
    st.fmts.add(raw.replace(/\d/g, "9"));
    if (!t) { st.bad++; return; }
    if (!/(Z|[+-]\d\d:?\d\d|GMT|UTC?|[ECMP][SD]T)\s*$/i.test(raw)) st.noTz++;
    if (t > now + 6e4) st.fut++;
    if (t < now - 10 * 864e5) st.old++;
    { let l = tag(b, ["link"]) || (b.match(/<link[^>]*href=["']([^"']+)/i) || [])[1] || ""; if (j.bing) try { l = new URL(l).searchParams.get("url") || l; } catch {} if (!j.bing) feedItems.push({ src: j.s, c: j.c, t, link: l.split("?")[0].replace(/\/$/, "") }); }
    const pub = Date.parse(tag(b, ["published"])), upd = Date.parse(tag(b, ["updated"]));
    if (pub && upd) st.pubVsUpd.push(upd - pub);
    let link = tag(b, ["link"]) || (b.match(/<link[^>]*href=["']([^"']+)/i) || [])[1] || "";
    if (j.bing) try { link = new URL(link).searchParams.get("url") || link; } catch {}
  });
  if (!j.bing || st.bad || st.fut || st.noTz) feedRows.push(`${j.c.padEnd(7)} ${j.s.slice(0, 40).padEnd(40)} n=${String(st.n).padStart(3)} unparsed=${st.bad} future=${st.fut} noTimezone=${st.noTz} older10d=${st.old}${st.pubVsUpd.length ? " updated-after-published(max)=" + fmt(Math.max(...st.pubVsUpd)) : ""}  e.g. ${[...st.fmts][0] || "-"}`);
});
console.log("=== FEEDS ===\n" + feedRows.sort().join("\n"));
// check the dates the site actually shows: every story in the published news against its own page
const live = JSON.parse(await get("https://raw.githubusercontent.com/benjaminpilotte-ops/newscope/gh-pages/data/news.json?t=" + now));
const shown = Object.values(live.categories).flat();
await pool(shown, 12, async (it) => { try { it.p = pageTimes(await get(it.url, 12000)); } catch (e) { it.err = e.message; } });
const ex = shown.filter((i) => i.p?.pub?.exact), res = { match: 0, near: 0, tz: 0, off: [] };
for (const i of ex) {
  const d = Date.parse(i.iso) - i.p.pub.t, h = Math.abs(d) / H;
  if (Math.abs(d) <= 5 * 6e4) res.match++; else if (Math.abs(d) <= 30 * 6e4) res.near++;
  else if (h >= 1.75 && h <= 14.3 && Math.abs(h - Math.round(h)) * 60 <= 15) res.tz++; else res.off.push(i);
}
console.log(`\n=== THE SITE'S DATES (${live.updatedAt}) ===\n${shown.length} stories · ${ex.length} pages state an exact time · ${shown.filter((i) => i.err).length} pages failed`);
console.log(`same time as the page (5 min): ${res.match} · within 30 min: ${res.near} · page has a time-zone mistake: ${res.tz} · different: ${res.off.length}`);
res.off.forEach((i) => console.log(`  ${fmt(Date.parse(i.iso) - i.p.pub.t)} site ${i.iso} page ${new Date(i.p.pub.t).toISOString()}${i.p.mod ? " mod " + new Date(i.p.mod.t).toISOString() : ""} ${i.source}: ${i.url.slice(0, 90)}`));
const ages = shown.map((i) => (now - Date.parse(i.iso)) / H);
console.log(`future times: ${ages.filter((a) => a < 0).length} · older than 10 days: ${ages.filter((a) => a > 240).length}`);

// how fresh is it: age of the published news, newest story per section, recent stories that are missing
const upd = Date.parse(live.updatedAt), siteUrls = new Set(shown.map((i) => i.url.split("?")[0].replace(/\/$/, "")));
console.log(`\n=== FRESHNESS ===\nnews built ${Math.round((now - upd) / 6e4)} min ago`);
const byCat = {}; for (const i of shown) if (!byCat[i.category] || i.iso > byCat[i.category]) byCat[i.category] = i.iso;
console.log("newest story per section: " + Object.entries(byCat).map(([c, iso]) => `${c} ${Math.round((upd - Date.parse(iso)) / 6e4)} min before the build`).join(" · "));
const recent = feedItems.filter((i) => i.t <= upd - 5 * 6e4 && i.t >= upd - 3 * H);
const missing = recent.filter((i) => !siteUrls.has(i.link));
console.log(`stories the news sites posted in the 3 hours before the build: ${recent.length} · on the site: ${recent.length - missing.length} · missing: ${missing.length}`);
const ms = {}; missing.forEach((i) => { ms[i.src] = (ms[i.src] || 0) + 1; });
console.log("missing by site: " + Object.entries(ms).sort((a, b) => b[1] - a[1]).map(([s, n]) => s + " " + n).join(", "));

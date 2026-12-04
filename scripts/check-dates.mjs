// Checks how accurate story dates are: compares the date each news feed gives with the
// date printed on the story's own page. Changes nothing; prints a report.
import fs from "node:fs";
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
function pageTimes(html) {
  const head = html.slice(0, 600000), out = {};
  const meta = (re) => { const m = head.match(re); return m ? Date.parse(m[1]) : 0; };
  out.pub = meta(/<meta[^>]+(?:property|name|itemprop)=["'](?:article:published_time|og:published_time|datePublished|pubdate|publish-date|parsely-pub-date|sailthru\.date|dc\.date)["'][^>]*content=["']([^"']+)/i)
    || meta(/<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name|itemprop)=["'](?:article:published_time|og:published_time|datePublished|pubdate|parsely-pub-date)["']/i)
    || meta(/"datePublished"\s*:\s*"([^"]+)"/i) || meta(/<time[^>]+datetime=["']([^"']+)["'][^>]*(?:pubdate|published)/i);
  out.mod = meta(/<meta[^>]+(?:property|name|itemprop)=["'](?:article:modified_time|og:updated_time|dateModified)["'][^>]*content=["']([^"']+)/i) || meta(/"dateModified"\s*:\s*"([^"]+)"/i);
  return out;
}
const feedRows = [], items = [];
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
    const pub = Date.parse(tag(b, ["published"])), upd = Date.parse(tag(b, ["updated"]));
    if (pub && upd) st.pubVsUpd.push(upd - pub);
    let link = tag(b, ["link"]) || (b.match(/<link[^>]*href=["']([^"']+)/i) || [])[1] || "";
    if (j.bing) try { link = new URL(link).searchParams.get("url") || link; } catch {}
    if (k < (j.bing ? 2 : 4) && /^https:/.test(link) && !/bing\.com|msn\.com/.test(link)) items.push({ src: j.s, c: j.c, bing: j.bing, link, raw, t });
  });
  if (!j.bing || st.bad || st.fut || st.noTz) feedRows.push(`${j.c.padEnd(7)} ${j.s.slice(0, 40).padEnd(40)} n=${String(st.n).padStart(3)} unparsed=${st.bad} future=${st.fut} noTimezone=${st.noTz} older10d=${st.old}${st.pubVsUpd.length ? " updated-after-published(max)=" + fmt(Math.max(...st.pubVsUpd)) : ""}  e.g. ${[...st.fmts][0] || "-"}`);
});
console.log("=== FEEDS ===\n" + feedRows.sort().join("\n"));
// compare with each story's own page
await pool(items, 10, async (it) => {
  try { const p = pageTimes(await get(it.link, 12000)); it.pub = p.pub; it.mod = p.mod; } catch (e) { it.err = e.message; }
});
const checked = items.filter((i) => i.pub), bySrc = {};
for (const i of checked) { i.d = i.t - i.pub; (bySrc[i.src] ||= []).push(i); }
const bucket = (f) => checked.filter(f).length;
console.log(`\n=== PAGES: ${items.length} stories, ${checked.length} pages state a publish time, ${items.filter((i) => i.err).length} pages failed ===`);
console.log(`feed time within 15 min of page: ${bucket((i) => Math.abs(i.d) <= 9e5)}   15m-2h: ${bucket((i) => Math.abs(i.d) > 9e5 && Math.abs(i.d) <= 2 * H)}   2h-24h: ${bucket((i) => Math.abs(i.d) > 2 * H && Math.abs(i.d) <= 24 * H)}   >24h: ${bucket((i) => Math.abs(i.d) > 24 * H)}`);
console.log("Feed says LATER than page by >2h (old story looks new):", bucket((i) => i.d > 2 * H), "  feed says EARLIER by >2h:", bucket((i) => i.d < -2 * H));
console.log("\n=== SOURCES WITH A GAP OVER 2h ===");
for (const [s, l] of Object.entries(bySrc).sort()) {
  const badL = l.filter((i) => Math.abs(i.d) > 2 * H);
  if (badL.length) console.log(`${s.slice(0, 45).padEnd(45)} ${badL.length}/${l.length}: ` + badL.map((i) => `${fmt(i.d)} (feed "${i.raw}" page ${new Date(i.pub).toISOString()}${i.mod ? " mod " + new Date(i.mod).toISOString() : ""}) ${i.link.slice(0, 90)}`).join("\n      "));
}
const noPub = items.filter((i) => !i.pub && !i.err).map((i) => i.src);
console.log("\nPages with no stated time:", Object.entries(noPub.reduce((a, s) => (a[s.replace(/^Bing:.*/, "Bing")] = (a[s.replace(/^Bing:.*/, "Bing")] || 0) + 1, a), {})).map(([s, n]) => s + "×" + n).join(", "));

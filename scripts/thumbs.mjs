// Makes a picture for every story, for the one-file Claude page (which can't load
// pictures from other websites). The story's real news photo is used when the news
// site has one; otherwise a preview card is drawn from the headline.
// All pictures are packed into a few big "sheets" so the page holds only a few images.
// Run after build-news.mjs, before bundle-app.mjs. Free: no AI, no paid service.
import fs from "node:fs/promises";
import sharp from "sharp";

const P = new URL("../public/", import.meta.url).pathname;
const OUT = P + "data/thumbs/";
// two sizes: sharp HD pictures for the stories people see first (the top of each section, most
// of all games), smaller ones for the rest, so the page stays light enough for a phone
const W = 320, H = 180, COLS = 8, ROWS = 6, PER = COLS * ROWS, MAX = 900;
const HW = 576, HH = 324, HCOLS = 4, HROWS = 4, HPER = HCOLS * HROWS;
const FEATURED = (cat) => cat === "gaming" ? 36 : 10;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Reader/2.0";

const LOOK = {
  gaming: ["Jeux vidéo", "#7c5cff", "#2a1d66"], food: ["Resto rapide", "#ff7a3d", "#6b2410"], store: ["Magasins", "#ffcf3f", "#6b4d00"],
  tech: ["Techno", "#3fd0ff", "#0b4157"], movies: ["Films", "#ff4d6d", "#5c1020"], music: ["Musique", "#ff5cc8", "#5a1446"],
  sport: ["Sport", "#4ee08a", "#0f4a2a"], cars: ["Autos", "#ff3b30", "#4d0d09"], canada: ["Canada", "#ff4040", "#4a0c0c"],
};
const xml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[c]));

function wrap(text, max, lines) {
  const out = []; let line = "";
  for (const w of text.split(/\s+/)) {
    if ((line + " " + w).trim().length > max) { if (line) out.push(line); line = w; if (out.length === lines) break; }
    else line = (line + " " + w).trim();
  }
  if (out.length < lines && line) out.push(line);
  if (out.length === lines && text.length > out.join(" ").length + 1) out[lines - 1] = out[lines - 1].replace(/\W*\s*\S*$/, "") + "…";
  return out;
}
// a preview card that describes the story: section, headline, source
function card(it) {
  const [label, a, b] = LOOK[it.category] || ["Nouvelles", "#ffb35c", "#4a3418"];
  const lines = wrap(it.title.replace(/\s+/g, " "), 24, 3);
  const y0 = 92 - (lines.length - 1) * 13;
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 320 180">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${b}"/><stop offset="1" stop-color="#14110e"/></linearGradient>
  <radialGradient id="r" cx=".85" cy=".1" r=".7"><stop offset="0" stop-color="${a}" stop-opacity=".55"/><stop offset="1" stop-color="${a}" stop-opacity="0"/></radialGradient></defs>
  <rect width="320" height="180" fill="url(#g)"/><rect width="320" height="180" fill="url(#r)"/>
  <circle cx="40" cy="30" r="70" fill="none" stroke="${a}" stroke-opacity=".35" stroke-width="10"/>
  <rect x="${320 - 36 - label.length * 8.6}" y="16" rx="10" width="${label.length * 8.6 + 20}" height="22" fill="${a}"/>
  <text x="${320 - 26 - label.length * 8.6}" y="32" font-family="DejaVu Sans" font-weight="bold" font-size="13" fill="#14110e">${xml(label.toUpperCase())}</text>
  ${lines.map((l, i) => `<text x="16" y="${y0 + i * 26}" font-family="DejaVu Sans" font-weight="bold" font-size="19" fill="#fff">${xml(l)}</text>`).join("")}
  <text x="16" y="166" font-family="DejaVu Sans" font-size="12" fill="#fff" fill-opacity=".7">${xml(it.source || "")}</text>
</svg>`);
}

async function photo(url, hd) {
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), 10000);
  try {
    const r = await fetch(url, { headers: { "user-agent": UA, accept: "image/webp,image/*;q=0.8" }, signal: ac.signal, redirect: "follow" });
    if (!r.ok || !/^image\//.test(r.headers.get("content-type") || "image/")) return null;
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length < 2000 || buf.length > 8e6) return null;
    const img = sharp(buf, { failOn: "none", animated: false });
    const m = await img.metadata();
    if (!m.width || m.width < 200 || m.height < 100) return null;
    const big = hd && m.width >= HW * .9;                           // never blow up a small photo
    const [w, h] = big ? [HW, HH] : [W, H];
    const raw = await img.resize(w, h, { fit: "cover", position: "attention", kernel: "lanczos3" }).sharpen({ sigma: .55, m1: .6, m2: 2 })
      .modulate({ saturation: 1.06 }).removeAlpha().raw().toBuffer();
    return { raw, hd: big };
  } catch { return null; } finally { clearTimeout(t); }
}
async function pool(list, n, fn) { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < list.length) { const k = i++; await fn(list[k], k); } })); }

// every story: the newest news, then the saved daily pages
const news = JSON.parse(await fs.readFile(P + "data/news.json", "utf8"));
const seen = new Set(), items = [];
const add = (it) => { if (it && it.id && !seen.has(it.id) && items.length < MAX) { seen.add(it.id); items.push(it); } };
for (const l of Object.values(news.categories)) l.forEach(add);
try {
  const ix = JSON.parse(await fs.readFile(P + "data/daily/index.json", "utf8"));
  for (const d of ix.dates) { try { (JSON.parse(await fs.readFile(P + `data/daily/${d}.json`, "utf8")).items || []).forEach(add); } catch {} }
} catch {}

const featured = new Set();
for (const [cat, l] of Object.entries(news.categories)) l.slice(0, FEATURED(cat)).forEach((it) => featured.add(it.id));
const tiles = new Array(items.length); let real = 0;
await pool(items, 10, async (it, k) => {
  const want = featured.has(it.id);
  let got = /^https:\/\//.test(it.image || "") ? await photo(it.image, want) : null;
  if (got) real++;
  else { const [w, h] = want ? [HW, HH] : [W, H]; got = { raw: await sharp(card(it), { density: want ? 160 : 96 }).resize(w, h).removeAlpha().raw().toBuffer(), hd: want }; }
  tiles[k] = got;
});

await fs.rm(OUT, { recursive: true, force: true }); await fs.mkdir(OUT, { recursive: true });
const map = {}; let sheets = 0, bytes = 0;
async function pack(list, w, h, cols, per, q) {
  for (let s0 = 0; s0 < list.length; s0 += per) {
    const part = list.slice(s0, s0 + per), rows = Math.ceil(part.length / cols), s = sheets++;
    const buf = await sharp({ create: { width: w * cols, height: h * rows, channels: 3, background: "#1c1916" } })
      .composite(part.map((k, i) => ({ input: tiles[k].raw, raw: { width: w, height: h, channels: 3 }, left: (i % cols) * w, top: Math.floor(i / cols) * h })))
      .webp({ quality: q, effort: 6, smartSubsample: true }).toBuffer();
    await fs.writeFile(OUT + `sheet-${s}.webp`, buf); bytes += buf.length;
    part.forEach((k, i) => { map[items[k].id] = [s, i % cols, Math.floor(i / cols), rows, cols]; });
  }
}
const idx = items.map((_, k) => k);
await pack(idx.filter((k) => tiles[k].hd), HW, HH, HCOLS, HPER, 60);
await pack(idx.filter((k) => !tiles[k].hd), W, H, COLS, PER, 56);
const hd = idx.filter((k) => tiles[k].hd).length;
await fs.writeFile(P + "data/thumbs.json", JSON.stringify({ w: W, h: H, cols: COLS, sheets, map }));
console.log(`thumbs: ${items.length} stories · ${real} real photos · ${items.length - real} preview cards · ${hd} in HD · ${sheets} sheets · ${Math.round(bytes / 1024)} KB`);

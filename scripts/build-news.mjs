// Simon Site Searcher news builder (free: no AI, no paid service).
// Runs on GitHub Actions every few hours. It reads public news feeds (RSS/Atom),
// keeps the newest stories per section, prepares a reader copy of each story,
// writes the daily "What's new today" page, and saves everything as JSON files
// in public/data/, which GitHub Pages serves with the site.
import fs from "node:fs/promises";
import crypto from "node:crypto";
import { fetchPage, extract, pageTimes } from "./reader.mjs";

const OUT = new URL("../public/data/", import.meta.url).pathname;
const SITE = process.env.SITE_URL || "https://raw.githubusercontent.com/benjaminpilotte-ops/newscope/gh-pages";
const TZ = "America/Toronto";
const MAX_AGE_DAYS = 10, PER_CAT = 40, READ_PER_CAT = 14, KEEP_DAYS = 30;
// Simon is here for games first: gaming keeps the most stories and the most reader copies
const LIMIT = (cat) => cat === "gaming" ? 110 : PER_CAT, READ_LIMIT = (cat) => cat === "gaming" ? 36 : READ_PER_CAT;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

// Sections and their free news feeds. ca = Canadian source, qc = Québec source.
export const FEEDS = {
  gaming: [
    ["IGN", "https://feeds.feedburner.com/ign/all"],
    ["GameSpot", "https://www.gamespot.com/feeds/mashup/"],
    ["Polygon", "https://www.polygon.com/rss/index.xml"],
    ["PC Gamer", "https://www.pcgamer.com/rss/"],
    ["Eurogamer", "https://www.eurogamer.net/feed"],
    ["PlayStation Blog", "https://blog.playstation.com/feed/"],
    ["Xbox Wire", "https://news.xbox.com/en-us/feed/"],
    ["Nintendo Life", "https://www.nintendolife.com/feeds/latest"],
    ["Rock Paper Shotgun", "https://www.rockpapershotgun.com/feed"],
    ["VGC", "https://www.videogameschronicle.com/feed/"],
    ["Kotaku", "https://kotaku.com/rss"],
    ["GamesRadar+", "https://www.gamesradar.com/feeds/articletype/news/"],
    ["Destructoid", "https://www.destructoid.com/feed/"],
    ["Push Square", "https://www.pushsquare.com/feeds/latest"],
    ["Pure Xbox", "https://www.purexbox.com/feeds/latest"],
    ["Gematsu", "https://www.gematsu.com/feed"],
    ["Insider Gaming", "https://insider-gaming.com/feed/"],
    ["The Verge Games", "https://www.theverge.com/rss/games/index.xml"],
    ["Dexerto", "https://www.dexerto.com/feed/"],
    ["Game Informer", "https://www.gameinformer.com/news.xml"],
    ["Jeuxvideo.com", "https://www.jeuxvideo.com/rss/rss-news.xml", "qc"],
    // more gaming news in French
    ["ActuGaming", "https://www.actugaming.net/feed/"],
    ["Gamekult", "https://www.gamekult.com/feed.xml"],
    ["Millenium", "https://www.millenium.org/rss"],
    ["Gameblog", "https://www.gameblog.fr/rssmap/rss_all.xml"],
    ["JV Québec (Pèse sur Start)", "https://www.pesesurstart.com/feed/", "qc"],
    ["Steam News", "https://store.steampowered.com/feeds/news/?l=english"],
  ],
  food: [
    ["Brand Eating", "https://www.brandeating.com/feeds/posts/default?alt=rss"],
    ["Eater", "https://www.eater.com/rss/index.xml"],
    ["Foodbeast", "https://www.foodbeast.com/feed/"],
    ["Delish", "https://www.delish.com/rss/all.xml/"],
    ["QSR Magazine", "https://www.qsrmagazine.com/feed/"],
  ],
  store: [
    ["RedFlagDeals", "https://forums.redflagdeals.com/feed/forum/9", "ca"],
    ["Slickdeals", "https://slickdeals.net/newsearch.php?mode=frontpage&searcharea=deals&searchin=first&rss=1"],
    ["9to5Toys", "https://9to5toys.com/feed/"],
    ["Retail Dive", "https://www.retaildive.com/feeds/news/"],
    ["Retail Insider", "https://retail-insider.com/feed/", "ca"],
    ["Hypebeast", "https://hypebeast.com/feed"],
  ],
  tech: [
    ["The Verge", "https://www.theverge.com/rss/index.xml"],
    ["TechCrunch", "https://techcrunch.com/feed/"],
    ["Engadget", "https://www.engadget.com/rss.xml"],
    ["Ars Technica", "https://feeds.arstechnica.com/arstechnica/index"],
    ["9to5Mac", "https://9to5mac.com/feed/"],
    ["Android Authority", "https://www.androidauthority.com/feed/"],
    ["MobileSyrup", "https://mobilesyrup.com/feed/", "ca"],
  ],
  movies: [
    ["Variety", "https://variety.com/v/film/feed/"],
    ["Deadline", "https://deadline.com/feed/"],
    ["Collider", "https://collider.com/feed/"],
    ["/Film", "https://www.slashfilm.com/feed/"],
    ["Screen Rant", "https://screenrant.com/feed/"],
    ["What's on Netflix", "https://www.whats-on-netflix.com/feed/"],
  ],
  music: [
    ["Billboard", "https://www.billboard.com/feed/"],
    ["Pitchfork", "https://pitchfork.com/rss/news/"],
    ["Rolling Stone", "https://www.rollingstone.com/music/music-news/feed/"],
    ["Consequence", "https://consequence.net/feed/"],
    ["NME", "https://www.nme.com/news/music/feed"],
    ["Stereogum", "https://www.stereogum.com/feed/"],
  ],
  sport: [
    ["ESPN", "https://www.espn.com/espn/rss/news"],
    ["NHL.com", "https://www.nhl.com/rss/news"],
    ["CBC Sports", "https://www.cbc.ca/webfeed/rss/rss-sports", "ca"],
    ["Sportsnet", "https://www.sportsnet.ca/feed/", "ca"],
    ["CBS Sports", "https://www.cbssports.com/rss/headlines/"],
    ["Yahoo Sports", "https://sports.yahoo.com/rss/"],
  ],
  cars: [
    ["Car and Driver", "https://www.caranddriver.com/rss/all.xml/"],
    ["Road & Track", "https://www.roadandtrack.com/rss/all.xml/"],
    ["Driving.ca", "https://driving.ca/feed/", "ca"],
    ["Electrek", "https://electrek.co/feed/"],
    ["Jalopnik", "https://jalopnik.com/rss"],
    ["Motor1", "https://www.motor1.com/rss/news/all/"],
    ["The Drive", "https://www.thedrive.com/feed"],
  ],
  canada: [
    ["CBC News", "https://www.cbc.ca/webfeed/rss/rss-topstories", "ca"],
    ["CBC Canada", "https://www.cbc.ca/webfeed/rss/rss-canada", "ca"],
    ["CBC Politics", "https://www.cbc.ca/webfeed/rss/rss-politics", "ca"],
    ["Global News", "https://globalnews.ca/feed/", "ca"],
    ["Radio-Canada", "https://ici.radio-canada.ca/rss/4159", "qc"],
    ["La Presse", "https://www.lapresse.ca/actualites/rss", "qc"],
    ["CBC Montreal", "https://www.cbc.ca/webfeed/rss/rss-canada-montreal", "qc"],
  ],
};
const LABEL = { gaming: "Jeux vidéo", food: "Resto rapide", store: "Magasins", tech: "Techno", movies: "Films", music: "Musique", sport: "Sport", cars: "Autos", canada: "Canada" };

// No investing, trading or crypto on this site.
const MONEY_RE = /\b(invest\w*|investi\w*|placement\w*|trading|traders?|day ?trad\w*|crypto\w*|bitcoin|btc|ethereum|dogecoin|solana|altcoin\w*|blockchain|nft\w*|memecoin\w*|stocks|stock market|share prices?|bourse|nasdaq|nyse|tsx|s&p|dow jones|etfs?|forex|dividend\w*|portfolio|hedge funds?|ipos?|penny stocks?|rrsp|reer|tfsa|celi|brokerage|robinhood|wealthsimple|questrade|coinbase|binance|kraken|casino|betting|sportsbook|parlay)\b/i;

// ---------- small helpers ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const id = (url) => crypto.createHash("sha1").update(url).digest("hex").slice(0, 16);
const dayOf = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", ndash: "–", mdash: "—", hellip: "…", eacute: "é", egrave: "è", agrave: "à", ccedil: "ç", ecirc: "ê", ocirc: "ô", icirc: "î", ucirc: "û", Eacute: "É", trade: "™", reg: "®", copy: "©" };
function decode(s) {
  return String(s || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => e[0] === "#" ? String.fromCodePoint(e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : (ENT[e] ?? m));
}
const text = (s, n) => decode(decode(s).replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim().slice(0, n);
function tag(block, names) {
  for (const n of names) {
    const m = block.match(new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)</${n}>`, "i"));
    if (m && m[1].trim()) return m[1];
  }
  return "";
}
function attr(block, re) { const m = block.match(re); return m ? decode(m[1]) : ""; }
function cleanUrl(u) {
  try { const x = new URL(decode(u).trim()); if (!/^https?:$/.test(x.protocol)) return "";
    for (const k of [...x.searchParams.keys()]) if (/^utm_|^(ref|cmpid|ncid|src)$/i.test(k)) x.searchParams.delete(k);
    return x.href; } catch { return ""; }
}

async function get(url, ms = 15000) {
  const res = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(ms),
    headers: { "user-agent": UA, accept: "application/rss+xml, application/atom+xml, application/xml, text/xml, */*" } });
  if (!res.ok) throw new Error("HTTP " + res.status);
  return res.text();
}

function parseFeed(xml, source, flag, cat) {
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) || [];
  const out = [];
  for (const b of blocks) {
    const title = text(tag(b, ["title"]), 200);
    let link = text(tag(b, ["link"]), 800) || attr(b, /<link[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)/i) || attr(b, /<link[^>]*href=["']([^"']+)/i) || text(tag(b, ["guid", "id"]), 800);
    link = cleanUrl(link);
    const when = Date.parse(text(tag(b, ["pubDate", "published", "updated", "dc:date"]), 60));
    if (!title || !link || !when) continue;
    const body = tag(b, ["description", "summary", "content:encoded", "content"]);
    const image = cleanUrl(attr(b, /<media:content[^>]*url=["']([^"']+)["'][^>]*(?:medium=["']image|type=["']image)/i) ||
      attr(b, /<media:thumbnail[^>]*url=["']([^"']+)/i) || attr(b, /<media:content[^>]*url=["']([^"']+\.(?:jpe?g|png|webp)[^"']*)/i) ||
      attr(b, /<enclosure[^>]*url=["']([^"']+)["'][^>]*type=["']image/i) || attr(b, /<enclosure[^>]*type=["']image[^>]*url=["']([^"']+)/i) ||
      attr(decode(body), /<img[^>]*src=["']([^"']+)/i));
    const what = text(body, 320);
    out.push({ id: id(link), title, what, date: dayOf(new Date(when)), iso: new Date(when).toISOString(), source, url: link,
      image: image.startsWith("https://") ? image : "", category: cat, ca: flag === "ca" || flag === "qc", qc: flag === "qc" });
  }
  return out;
}

async function pool(list, n, fn) {
  const res = new Array(list.length); let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < list.length) { const k = i++; try { res[k] = await fn(list[k], k); } catch (e) { res[k] = { error: e }; } } }));
  return res;
}

// ---------- 1. read every feed ----------
const now = Date.now(), minTime = now - MAX_AGE_DAYS * 864e5;
const jobs = Object.entries(FEEDS).flatMap(([cat, list]) => list.map(([source, url, flag]) => ({ cat, source, url, flag })));
const report = [];
const results = await pool(jobs, 8, async (j) => {
  const xml = await get(j.url);
  const items = parseFeed(xml, j.source, j.flag, j.cat);
  report.push(`${j.cat.padEnd(7)} ${String(items.length).padStart(3)}  ${j.source}`);
  return items;
});
results.forEach((r, k) => { if (r?.error) report.push(`${jobs[k].cat.padEnd(7)} FAIL  ${jobs[k].source}: ${r.error.message}`); });

const categories = {}, seen = new Set();
for (const cat of Object.keys(FEEDS)) {
  const all = results.filter((r, k) => jobs[k].cat === cat && Array.isArray(r)).flat()
    .filter((it) => Date.parse(it.iso) >= minTime && Date.parse(it.iso) <= now + 36e5 && !MONEY_RE.test(it.title + " " + it.what))
    .sort((a, b) => b.iso.localeCompare(a.iso));
  // newest first, but no more than 3 in a row from the same site, no duplicates
  const list = [], perSource = {};
  for (const it of all) {
    if (list.length >= LIMIT(cat)) break;
    const key = it.title.toLowerCase().replace(/\W+/g, " ").trim();
    if (seen.has(it.url) || seen.has(key)) continue;
    if ((perSource[it.source] = (perSource[it.source] || 0) + 1) > Math.ceil(LIMIT(cat) / (cat === "gaming" ? 6 : 3))) continue;
    seen.add(it.url); seen.add(key); list.push(it);
  }
  categories[cat] = list;
}

// ---------- 1b. news about each big store (Bing News search feeds) ----------
const BIG_STORES = [
  ["Amazon", "Amazon Canada"], ["Walmart", "Walmart Canada"], ["Costco", "Costco Canada"], ["Best Buy", "Best Buy Canada"],
  ["Canadian Tire", "Canadian Tire"], ["IKEA", "IKEA Canada"], ["Home Depot", "Home Depot Canada"], ["RONA", "RONA Réno-Dépôt"],
  ["Loblaw", "Loblaw Provigo Maxi No Frills"], ["Metro", "Metro épicerie Super C"], ["Sobeys / IGA", "Sobeys IGA"],
  ["Shoppers Drug Mart", "Shoppers Drug Mart Pharmaprix"], ["Jean Coutu", "Jean Coutu"], ["Dollarama", "Dollarama"],
  ["Giant Tiger", "Giant Tiger"], ["Winners / HomeSense", "Winners HomeSense"], ["Simons", "La Maison Simons"],
  ["Sport Chek", "Sport Chek Sports Experts"], ["Staples", "Staples Canada Bureau en Gros"], ["Apple Store", "Apple Store"],
  ["Nike", "Nike store"], ["Lululemon", "Lululemon"], ["Sephora", "Sephora Canada"], ["LEGO", "LEGO store"], ["Target", "Target store"],
  ["GameStop / EB Games", "GameStop EB Games"], ["Shein", "Shein"], ["Temu", "Temu"], ["Leon's / The Brick / Structube", "Leon's The Brick Structube"],
  ["Toys R Us", "Toys R Us Canada"],
  ["McDonald's", "McDonald's Canada", "food"], ["Tim Hortons", "Tim Hortons", "food"], ["Starbucks", "Starbucks", "food"], ["A&W", "A&W Canada", "food"],
  ["Burger King", "Burger King", "food"], ["Subway", "Subway restaurant", "food"], ["Taco Bell", "Taco Bell", "food"], ["Popeyes", "Popeyes", "food"],
  ["KFC", "KFC Canada", "food"], ["Wendy's", "Wendy's", "food"], ["Domino's", "Domino's Pizza", "food"], ["St-Hubert", "St-Hubert", "food"],
  // so every search option has stories behind it
  ["", "NHL", "sport"], ["", "Canadiens de Montréal", "sport", "qc"], ["", "Toronto Maple Leafs", "sport", "ca"], ["", "Ottawa Senators", "sport", "ca"],
  ["", "NBA Raptors", "sport"], ["", "NFL", "sport"], ["", "CFL Alouettes", "sport", "ca"], ["", "MLB Blue Jays", "sport"], ["", "CF Montréal soccer", "sport", "qc"],
  ["", "Premier League", "sport"], ["", "Formula 1", "sport"], ["", "UFC", "sport"], ["", "tennis", "sport"],
  ["", "upcoming video game release dates", "gaming"], ["", "The Game Awards", "gaming"], ["", "Nintendo Direct", "gaming"], ["", "PlayStation State of Play", "gaming"],
  ["", "Xbox Game Pass", "gaming"], ["", "PlayStation Plus games", "gaming"], ["", "Steam sale", "gaming"], ["", "Epic Games Store free game", "gaming"],
  ["", "Pokémon game", "gaming"], ["", "Zelda Mario Nintendo game", "gaming"], ["", "Minecraft", "gaming"], ["", "Roblox", "gaming"], ["", "Valorant League of Legends esports", "gaming"],
  ["", "Elden Ring FromSoftware", "gaming"], ["", "Battlefield 6", "gaming"], ["", "EA Sports FC NHL game", "gaming"], ["", "Assassin's Creed Ubisoft", "gaming"],
  ["", "game leak rumor", "gaming"], ["", "video game review", "gaming"], ["", "indie game", "gaming"], ["", "Rockstar Games", "gaming"], ["", "jeux vidéo nouveautés", "gaming", "qc"],
  ["", "GTA 6", "gaming"], ["", "PlayStation PS5", "gaming"], ["", "Xbox", "gaming"], ["", "Nintendo Switch 2", "gaming"], ["", "Steam PC games", "gaming"], ["", "Fortnite", "gaming"], ["", "Call of Duty", "gaming"],
  ["", "Apple iPhone", "tech"], ["", "Samsung Galaxy", "tech"], ["", "Google Pixel Android", "tech"], ["", "Nvidia AMD", "tech"], ["", "ChatGPT OpenAI", "tech"], ["", "Microsoft Windows", "tech"],
  ["", "movie trailer", "movies"], ["", "box office weekend", "movies"], ["", "Netflix new series", "movies"], ["", "Disney+ Marvel", "movies"],
  ["", "new album release", "music"], ["", "concert tour dates", "music"], ["", "musique québécoise", "music", "qc"], ["", "hip-hop rap new", "music"],
  ["", "Québec", "canada", "qc"], ["", "Montréal", "canada", "qc"], ["", "Ontario", "canada", "ca"], ["", "Alberta", "canada", "ca"], ["", "British Columbia", "canada", "ca"],
  ["", "Environment Canada weather warning", "canada", "ca"], ["", "Ottawa federal government", "canada", "ca"],
  ["", "Toyota", "cars"], ["", "Ford", "cars"], ["", "Tesla", "cars"], ["", "Honda", "cars"], ["", "Infiniti Nissan", "cars"], ["", "car recall Canada", "cars", "ca"], ["", "electric vehicle EV", "cars"],
];
// store news from finance sites is about investing: leave it out
const MONEY_MORE = /((?<!in |out of |back in )\bstock\b|\bshares?\b(?! (a|the|his|her|their|its|new|photos?|video))|shareholders?|buy rating|sell rating|hold rating|price target|analysts?\b|earnings|quarterly results|market cap|valuation|outperform|underperform|upgrade[sd]? to|downgrade[sd]?|short sellers?|wall street|\bbuy now\?)/i;
const MONEY_HOSTS = /(^|\.)(finance\.yahoo|marketbeat|fool|zacks|seekingalpha|investing|tipranks|nasdaq|benzinga|simplywall|stocktitan|gurufocus|investorplace|barrons|marketwatch|thestreet|insidermonkey|morningstar|financialpost|theglobeandmail\.com\/investing|ainvest|tradingview|stockstory|247wallst|baystreet|moneysense)\./i;
// Bing News writes Pacific time but labels it GMT (checked against the story pages: 8 hours off).
// Read its clock as Pacific time. If that would put stories in the future, Bing fixed it: keep it as is.
function pacific(t) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
    .formatToParts(t).map((x) => [x.type, x.value]));
  return t - (Date.UTC(+p.year, p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - t);
}
function bingUrl(u) { try { const x = new URL(decode(u)); return x.searchParams.get("url") || u; } catch { return u; } }
const storeNews = await pool(BIG_STORES, 4, async ([name, q, cat = "store", flag]) => {
  const xml = await get(`https://www.bing.com/news/search?q=${encodeURIComponent(q)}&format=rss&cc=CA&setlang=en-CA&qft=sortbydate%3d%221%22`, 15000);
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || [];
  const out = []; out.raw = blocks.length;
  for (const b of blocks) {
    const title = text(tag(b, ["title"]), 200), link = cleanUrl(bingUrl(text(tag(b, ["link"]), 1500)));
    const when = Date.parse(text(tag(b, ["pubDate"]), 60));
    if (!title || !/^https:\/\//.test(link) || !when || /bing\.com|msn\.com/.test(new URL(link).hostname)) continue;
    let image = text(tag(b, ["News:Image"]), 600).replace(/^http:/, "https:");
    if (image) image += (image.includes("?") ? "&" : "?") + "w=640&h=360&c=7";
    const source = text(tag(b, ["News:Source"]), 80) || new URL(link).hostname.replace(/^www\./, "");
    out.push({ id: id(link), title, what: text(tag(b, ["description"]), 320), date: dayOf(new Date(when)), iso: new Date(when).toISOString(),
      source, url: link, image, category: cat, store: name || undefined, ca: flag === "ca" || flag === "qc" || /\.ca$/.test(new URL(link).hostname), qc: flag === "qc" });
  }
  const shifted = out.map((it) => pacific(Date.parse(it.iso)));
  if (!shifted.some((t) => t > now + 6e5)) out.forEach((it, k) => { it.iso = new Date(shifted[k]).toISOString(); it.date = dayOf(new Date(shifted[k])); });
  out.forEach((it) => { it.bing = true; });
  const kept = out.filter((it) => Date.parse(it.iso) >= minTime && !MONEY_RE.test(it.title + " " + it.what) && !MONEY_MORE.test(it.title + " " + it.what) && !MONEY_HOSTS.test(new URL(it.url).hostname + new URL(it.url).pathname)).sort((a, b) => b.iso.localeCompare(a.iso)).slice(0, cat === "gaming" ? 6 : 4);
  report.push(`${cat.padEnd(7)} ${String(kept.length).padStart(3)}  Bing: ${q} (${blocks.length} found)`);
  return kept;
});
let storeAdded = 0;
storeNews.forEach((r, k) => {
  if (!Array.isArray(r)) { report.push(`store   FAIL  ${BIG_STORES[k][0]} (Bing): ${r?.error?.message}`); return; }
  for (const it of r) {
    const key = it.title.toLowerCase().replace(/\W+/g, " ").trim();
    if (seen.has(it.url) || seen.has(key)) continue;
    seen.add(it.url); seen.add(key); categories[it.category].push(it); storeAdded++;
  }
});
for (const c of Object.keys(categories)) categories[c].sort((a, b) => b.iso.localeCompare(a.iso));
console.log(`targeted searches: ${storeAdded} stories from ${storeNews.filter((r) => Array.isArray(r) && r.length).length}/${BIG_STORES.length} searches`);

// ---------- 2. reader copies for the top stories (and a photo when the feed had none) ----------
await fs.rm(OUT, { recursive: true, force: true });
await fs.mkdir(OUT + "read", { recursive: true });
await fs.mkdir(OUT + "daily", { recursive: true });
const toRead = Object.entries(categories).flatMap(([c, l]) => l.slice(0, READ_LIMIT(c)));
const readSet = new Set(toRead);
let readOk = 0;
// every story: open its page to check the date (only the top of the page, except for stories we copy)
const allItems = Object.values(categories).flat();
await pool(allItems, 14, async (it) => {
  const { html, finalUrl } = await fetchPage(it.url, readSet.has(it) ? undefined : 900000);
  it._page = pageTimes(html);
  if (!readSet.has(it)) { if (!it.image) { const m = html.match(/<meta[^>]+property=["']og:image["'][^>]*content=["'](https:\/\/[^"']+)/i); if (m) it.image = decode(m[1]); } return; }
  const page = extract(html, finalUrl);
  if (!it.image && page.image) it.image = page.image;
  if (page.blocks.filter((b) => b.t === "p").length < 2) return;
  await fs.writeFile(OUT + `read/${it.id}.json`, JSON.stringify({ ...page, url: it.url }));
  it.read = true; readOk++;
});

// ---------- 2b. the right date for every story ----------
// The feed and the story's own page can both be wrong: some feeds give the time the story was
// last changed, some pages write local time as if it were world time. Compare both and keep the
// one that holds up. Old stories that came back after an edit are taken out.
function urlDay(u) { const m = u.match(/\/(20\d\d)[\/-](0[1-9]|1[0-2])(?:[\/-]([0-3]\d))?[\/-]/); return m ? { y: m[1], m: m[2], d: m[3] } : null; }
function pageFits(u, t) {
  const d = urlDay(u); if (!d) return true;
  return d.d ? Math.abs(t - Date.parse(`${d.y}-${d.m}-${d.d}T12:00:00Z`)) < 2.5 * 864e5 : Math.abs(t - Date.parse(`${d.y}-${d.m}-15T12:00:00Z`)) < 48 * 864e5;
}
const H = 36e5, DATES = { checked: 0, same: 0, fromPage: 0, pageWrong: 0, old: 0, noPage: 0, future: 0 };
for (const it of allItems) {
  const F = Date.parse(it.iso), P = it._page?.pub; let T = F;
  if (!P || !pageFits(it.url, P.t) || P.t > now + 6e5) DATES.noPage++;
  else {
    DATES.checked++;
    const d = P.t - F, ad = Math.abs(d), hours = ad / H, offHour = Math.abs(hours - Math.round(hours)) * 60;
    if (!P.exact) { if (d < -2 * 864e5) { T = P.t; DATES.fromPage++; } else DATES.same++; }          // the page gives only a day
    else if (ad <= 90 * 6e4) { T = P.t; if (ad > 5 * 6e4) DATES.fromPage++; else DATES.same++; }       // close: the page's own time is the exact one
    else if (hours >= 1.75 && hours <= 14.3 && offHour <= 15) DATES.pageWrong++;                       // whole hours off: the page mixed up time zones
    else { T = P.t; DATES.fromPage++; }                                                                  // the feed gave the wrong time
  }
  if (T > now) { T = now; DATES.future++; }
  it.iso = new Date(T).toISOString(); it.date = dayOf(new Date(T));
  delete it._page; delete it.bing;
}
for (const c of Object.keys(categories)) {
  const before = categories[c].length;
  categories[c] = categories[c].filter((it) => Date.parse(it.iso) >= minTime).sort((a, b) => b.iso.localeCompare(a.iso));
  DATES.old += before - categories[c].length;
}
console.log(`dates: ${DATES.checked} checked on the story's own page · ${DATES.same} matched · ${DATES.fromPage} corrected from the page · ${DATES.pageWrong} page had the wrong time zone (kept the feed) · ${DATES.old} old stories removed · ${DATES.noPage} pages gave no date · ${DATES.future} future times fixed`);

// ---------- 3. the daily page ----------
const today = dayOf(new Date()), yday = dayOf(new Date(now - 864e5));
const highlights = [];
for (const [cat, list] of Object.entries(categories)) {
  const fresh = list.filter((it) => it.date === today || it.date === yday);
  fresh.sort((a, b) => (b.date === today) - (a.date === today) || (!!b.image - !!a.image) || b.iso.localeCompare(a.iso));
  for (const it of fresh.slice(0, 2)) highlights.push({ ...it, fresh: it.date === today });
}
const leads = ["gaming", "canada", "tech", "movies", "cars", "food", "store", "music", "sport"]
  .map((c) => highlights.find((h) => h.category === c)).filter(Boolean).slice(0, 4);
const brief = leads.length
  ? "À la une aujourd’hui : " + leads.map((h) => `${LABEL[h.category]} : ${h.title.replace(/[.!?]+$/, "")}`).join(". ") + "."
  : "";

// keep the days before (read them back from the live site)
let dates = [];
try { dates = (JSON.parse(await get(`${SITE}/data/daily/index.json`, 10000)).dates || []).filter((d) => d !== today); } catch {}
dates = [today, ...dates].slice(0, KEEP_DAYS);
await pool(dates.slice(1), 6, async (d) => { await fs.writeFile(OUT + `daily/${d}.json`, await get(`${SITE}/data/daily/${d}.json`, 10000)); });
const kept = [today];
for (const d of dates.slice(1)) { try { await fs.access(OUT + `daily/${d}.json`); kept.push(d); } catch {} }
await fs.writeFile(OUT + `daily/${today}.json`, JSON.stringify({ date: today, updatedAt: new Date().toISOString(), brief, items: highlights }));
await fs.writeFile(OUT + "daily/index.json", JSON.stringify({ dates: kept }));

// ---------- 4. the news file ----------
const total = Object.values(categories).reduce((n, l) => n + l.length, 0);
const okFeeds = results.filter((r) => Array.isArray(r) && r.length).length;
await fs.writeFile(OUT + "news.json", JSON.stringify({ updatedAt: new Date().toISOString(), sources: okFeeds, total, categories }));

console.log(report.sort().join("\n"));
console.log(`\n${okFeeds}/${jobs.length} feeds OK · ${total} stories · ${readOk}/${toRead.length} reader copies · ${highlights.length} highlights for ${today}`);
for (const [c, l] of Object.entries(categories)) console.log(`${c.padEnd(7)} ${l.length} stories, newest ${l[0]?.date || "-"}`);
if (total < 30) { console.error("Too few stories, something is wrong."); process.exit(1); }

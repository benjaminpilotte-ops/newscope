// Reader: opens a news page on the server and turns it into plain blocks of
// text (title, paragraphs, sub-titles, list items, pictures) so the visitor can
// read it on Simon Site Searcher. No HTML, scripts or styles from the page are kept.
import dns from "node:dns/promises";
import net from "node:net";
import { Readability } from "@mozilla/readability";
import { parseHTML } from "linkedom";

const MAX_BYTES = 3 * 1024 * 1024;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36 Reader/2.0";

function privateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const v = ip.toLowerCase();
  if (v.startsWith("::ffff:")) return privateIp(v.slice(7));
  return v === "::" || v === "::1" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80");
}

// Only public web pages: http(s), normal host names that resolve to public addresses.
async function safeUrl(raw) {
  let u; try { u = new URL(raw); } catch { return null; }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password) return null;
  if (u.port && !["80", "443"].includes(u.port)) return null;
  const host = u.hostname.toLowerCase();
  if (net.isIP(host.replace(/^\[|\]$/g, "")) || !host.includes(".") || /\.(local|internal|localhost|lan)$/.test(host)) return null;
  try { const addrs = await dns.lookup(host, { all: true }); if (!addrs.length || addrs.some((a) => privateIp(a.address))) return null; }
  catch { return null; }
  return u;
}

export async function fetchPage(raw, maxBytes = MAX_BYTES) {
  let url = raw;
  for (let hop = 0; hop < 5; hop++) {
    const u = await safeUrl(url);
    if (!u) throw new Error("blocked url");
    const res = await fetch(u, { redirect: "manual", signal: AbortSignal.timeout(12000),
      headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml", "accept-language": "en-CA,en;q=0.9,fr-CA;q=0.8" } });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) { url = new URL(res.headers.get("location"), u).href; continue; }
    if (!res.ok) throw new Error("page answered " + res.status);
    if (!/html|xml/i.test(res.headers.get("content-type") || "")) throw new Error("not a web page");
    const reader = res.body.getReader(); const chunks = []; let n = 0;
    for (;;) { const { done, value } = await reader.read(); if (done) break; n += value.length; if (n > maxBytes) { reader.cancel(); break; } chunks.push(value); }
    return { html: Buffer.concat(chunks).toString("utf8"), finalUrl: u.href };
  }
  throw new Error("too many redirects");
}

// When the page says the story came out (and was last changed). exact = the page gave a time with a time zone.
function when(v) {
  v = String(v || "").trim(); if (!v) return null;
  const t = Date.parse(v); if (!t) return null;
  return { t, exact: /T?\d\d:\d\d.*(Z|[+-]\d\d:?\d\d)$/i.test(v) };
}
export function pageTimes(html) {
  const head = html.slice(0, 800000);
  const metaOf = (names) => {
    for (const n of names) {
      const m = head.match(new RegExp(`<meta[^>]+(?:property|name|itemprop)=["']${n}["'][^>]*content=["']([^"']+)`, "i")) ||
                head.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name|itemprop)=["']${n}["']`, "i"));
      const w = m && when(m[1]); if (w) return w;
    }
    return null;
  };
  const ld = (k) => { const m = head.match(new RegExp(`"${k}"\\s*:\\s*"([^"]+)"`, "i")); return m && when(m[1]); };
  const pub = metaOf(["article:published_time", "og:published_time", "datePublished", "parsely-pub-date", "pubdate", "publish-date", "sailthru\\.date"]) || ld("datePublished") ||
    (() => { const m = head.match(/<time[^>]+datetime=["']([^"']+)["'][^>]*(?:pubdate|itemprop=["']datePublished)/i); return m && when(m[1]); })();
  const mod = metaOf(["article:modified_time", "og:updated_time", "dateModified"]) || ld("dateModified");
  return { pub, mod };
}

const clean = (s, n = 2000) => String(s || "").replace(/\s+/g, " ").trim().slice(0, n);
function absImg(src, base) {
  try { const u = new URL(src, base); return u.protocol === "https:" ? u.href.slice(0, 800) : ""; } catch { return ""; }
}

export function extract(html, url) {
  const { document } = parseHTML(html);
  const meta = (sel) => clean(document.querySelector(sel)?.getAttribute("content"), 400);
  const info = {
    title: meta('meta[property="og:title"]') || clean(document.querySelector("title")?.textContent, 300),
    site: meta('meta[property="og:site_name"]') || new URL(url).hostname.replace(/^www\./, ""),
    image: absImg(meta('meta[property="og:image"]') || meta('meta[name="twitter:image"]'), url),
    date: (meta('meta[property="article:published_time"]') || meta('meta[name="date"]') || meta('meta[itemprop="datePublished"]')).slice(0, 10),
    description: meta('meta[property="og:description"]') || meta('meta[name="description"]'),
  };
  let article = null;
  try { article = new Readability(document, { charThreshold: 300 }).parse(); } catch {}
  const blocks = [];
  if (article?.content) {
    const { document: d } = parseHTML("<!doctype html><html><body>" + article.content + "</body></html>");
    let chars = 0;
    for (const el of d.querySelectorAll("p, h2, h3, h4, li, blockquote, img, figcaption")) {
      if (blocks.length >= 120 || chars > 40000) break;
      const tag = el.tagName.toLowerCase();
      if (tag === "img") {
        const src = absImg(el.getAttribute("src") || el.getAttribute("data-src"), url);
        if (src && src !== info.image && !blocks.some((b) => b.src === src)) blocks.push({ t: "img", src, alt: clean(el.getAttribute("alt"), 200) });
        continue;
      }
      if (tag === "p" && el.closest("li, blockquote")) continue;
      const text = clean(el.textContent);
      if (text.length < (tag === "p" ? 25 : 3)) continue;
      blocks.push({ t: tag === "li" ? "li" : tag === "blockquote" ? "quote" : tag === "figcaption" ? "cap" : /^h/.test(tag) ? "h" : "p", text });
      chars += text.length;
    }
    if (!info.title) info.title = clean(article.title, 300);
    info.byline = clean(article.byline, 120);
  }
  return { ...info, blocks };
}

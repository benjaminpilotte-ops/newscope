// Finds the preview image of a news page: the og:image / twitter:image that the
// site itself provides for link previews (what you see when the link is shared).
// Safe fetching: https only, no IP addresses or local hosts, 5 s timeout, 400 KB max.

const BLOCKED_HOST = /^(localhost|.*\.local|.*\.internal|\d{1,3}(\.\d{1,3}){3}|\[.*\])$/i;

function safeUrl(u, base) {
  try {
    const url = new URL(u, base);
    if (url.protocol !== "https:" || BLOCKED_HOST.test(url.hostname)) return null;
    return url;
  } catch { return null; }
}

function metaContent(html, names) {
  for (const name of names) {
    const a = new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]*content=["']([^"']+)["']`, "i").exec(html);
    if (a) return a[1];
    const b = new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']${name}["']`, "i").exec(html);
    if (b) return b[1];
  }
  return "";
}
const decode = (s) => s.replace(/&amp;/g, "&").replace(/&#x2F;/gi, "/").replace(/&#47;/g, "/").replace(/&quot;/g, '"').trim();

export async function previewImage(pageUrl) {
  const url = safeUrl(pageUrl);
  if (!url) return "";
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 5000);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal, redirect: "follow",
      headers: { "user-agent": "Mozilla/5.0 (compatible; NewScopeBot/1.0; link preview)", accept: "text/html" },
    });
    if (!res.ok || !/text\/html/i.test(res.headers.get("content-type") || "")) return "";
    // read at most ~400 KB: the meta tags are in the <head>
    const reader = res.body.getReader(); let html = "", bytes = 0; const dec = new TextDecoder();
    while (bytes < 400_000) {
      const { done, value } = await reader.read(); if (done) break;
      bytes += value.length; html += dec.decode(value, { stream: true });
      if (/<\/head>/i.test(html)) break;
    }
    reader.cancel().catch(() => {});
    const raw = decode(metaContent(html, ["og:image:secure_url", "og:image", "twitter:image", "twitter:image:src"]));
    const img = raw && safeUrl(raw, res.url || url);
    return img && img.href.length < 800 ? img.href : "";
  } catch { return ""; }
  finally { clearTimeout(timer); }
}

// Adds an `image` to each item (6 pages at a time). Items without one keep their 3D object.
export async function addImages(items) {
  const out = items.slice();
  for (let i = 0; i < out.length; i += 6) {
    await Promise.all(out.slice(i, i + 6).map(async (it) => { it.image = await previewImage(it.url); }));
  }
  return out;
}

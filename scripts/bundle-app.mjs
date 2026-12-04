// Packs the whole site into ONE html file (public/app.html) for the Claude page:
// three.js, Simon's car, the news, every daily page and the reader copies are
// all inside it, because a Claude page can't load files from other websites.
// Run after build-news.mjs. Free: no AI, no paid service.
import fs from "node:fs/promises";

const P = new URL("../public/", import.meta.url).pathname;
const read = (f) => fs.readFile(P + f, "utf8");
let s = await read("index.html");
const rep = (a, b) => { if (!s.includes(a)) throw new Error("bundle: can't find " + a.slice(0, 70)); s = s.split(a).join(b); };
const safe = (o) => JSON.stringify(o).replace(/</g, "\\u003c");

// data: news (no remote photos: a Claude page can't show them), daily pages, reader copies
const news = JSON.parse(await read("data/news.json"));
for (const l of Object.values(news.categories)) for (const it of l) it.image = "";
const ix = JSON.parse(await read("data/daily/index.json"));
const days = {};
for (const d of ix.dates) { try { const day = JSON.parse(await read(`data/daily/${d}.json`)); for (const it of day.items || []) it.image = ""; days[d] = day; } catch {} }
const reads = {};
for (const f of await fs.readdir(P + "data/read").catch(() => [])) {
  const r = JSON.parse(await read("data/read/" + f));
  reads[f.replace(/\.json$/, "")] = { site: r.site, byline: r.byline, blocks: r.blocks.filter((b) => b.t !== "img") };
}
const dates = ix.dates.filter((d) => days[d]);

// libraries and pictures inside the page
const three = (await fs.readFile(new URL("../node_modules/three/build/three.min.js", import.meta.url), "utf8")).replace(/<\/script/g, "<\\/script");
rep('<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js" defer></script>', "<script>" + three + "</script>");
const car = "data:image/webp;base64," + (await fs.readFile(P + "simon/car34.webp")).toString("base64");
rep('"simon/car34.webp"', '"' + car + '"');

// the page reads the packed data instead of files
rep('var newsReady = fetch("data/news.json", { cache:"no-cache" }).then(function(r){ return r.ok ? r.json() : null; }).then(function(j){ NEWS = j; return j; }).catch(function(){ return null; });',
  "var newsReady = Promise.resolve(NEWS = window.__NS.news);");
rep('json("data/daily/index.json").then(function(ix){', "Promise.resolve({ dates: window.__NS.dates }).then(function(ix){");
rep('return json("data/daily/" + want + ".json").then(function(d){', "return Promise.resolve(window.__NS.days[want]).then(function(d){");
// stories open in the reader built into the page
rep('function readHref(it){ return "read.html?id=" + encodeURIComponent(it.id || "") + "&u=" + encodeURIComponent(it.url); }',
  'function readHref(it){ return "#"; }');
// no separate Simon page here: the car is on the main page
rep('$("simonLink").hidden = id !== "cars";', '$("simonLink").hidden = true;');
s = s.replace(/<link rel="manifest"[^>]*>\n/, "").replace(/<link rel="apple-touch-icon"[^>]*>\n/, "").replace(/href="simon\/"/g, 'href="#"');
s = s.split("aux 15 minutes").join("chaque heure");

// story pictures: a few packed sheets (see thumbs.mjs), one class per sheet
let thumbs = null, sheetCss = "";
try {
  thumbs = JSON.parse(await read("data/thumbs.json"));
  for (let i = 0; i < thumbs.sheets; i++) sheetCss += `.tsh${i}{background-image:url(data:image/webp;base64,${(await fs.readFile(P + `data/thumbs/sheet-${i}.webp`)).toString("base64")})}\n`;
} catch { thumbs = null; }
const data = `<script>window.__NS = { news: ${safe(news)}, dates: ${safe(dates)}, days: ${safe(days)}, read: ${safe(reads)}, thumbs: ${safe(thumbs)} };</script>\n` + (sheetCss ? `<style>${sheetCss}</style>\n` : "");
s = s.replace("<style>", data + "<style>");

// reader overlay
const reader = `
<div id="rd" class="rd" hidden role="dialog" aria-modal="true" aria-labelledby="rdT">
  <div class="rd-in">
    <button type="button" class="rd-x mono" id="rdX">← Retour</button>
    <div class="rd-p" id="rdP" aria-hidden="true"></div>
    <p class="rd-k mono" id="rdK"></p>
    <h2 id="rdT"></h2>
    <p class="rd-l" id="rdL"></p>
    <div class="rd-b" id="rdB"></div>
    <p class="rd-s" id="rdS"></p>
  </div>
</div>
<style>
  .rd{position:fixed;inset:0;z-index:60;background:#1c1916;overflow-y:auto;-webkit-overflow-scrolling:touch}
  .rd-in{max-width:700px;margin:0 auto;padding:calc(18px + env(safe-area-inset-top)) 20px 80px}
  .rd-x{padding:10px 16px;border-radius:999px;border:1px solid var(--edge);background:rgba(255,255,255,.06);color:var(--ink);cursor:pointer}
  .rd-k{color:var(--accent);margin:26px 0 8px}
  .rd-p{position:relative;aspect-ratio:16/9;border-radius:16px;overflow:hidden;margin:22px 0 0;border:1px solid var(--edge)} .rd-p:empty{display:none}
  .rd h2{font:800 clamp(1.5rem,5vw,2.3rem)/1.12 var(--display);margin:0 0 12px}
  .rd-l{color:var(--soft);font-size:1.05rem;margin:0 0 22px}
  .rd-b{font-size:1.1rem;line-height:1.7} .rd-b p{margin:0 0 1em} .rd-b h3{font-size:1.2rem;margin:1.4em 0 .5em}
  .rd-b blockquote{margin:1.2em 0;padding-left:1em;border-left:3px solid var(--accent);color:var(--soft);font-style:italic}
  .rd-b ul{padding-left:1.2em} .rd-n{border:1px solid var(--edge);border-radius:14px;padding:14px 16px;color:var(--soft)}
  .rd-s{margin-top:30px;padding-top:16px;border-top:1px solid var(--edge);color:var(--soft);font-size:.9rem}
  .rd-s a{color:var(--ink)}
  .rd-open{overflow:hidden}
  .rd{transition:opacity .35s ease,transform .45s cubic-bezier(.2,.9,.2,1)}
  .rd.enter{opacity:0;transform:translateY(40px)}
  .rd.leave{opacity:0;transform:translateY(24px);transition-duration:.25s}
  .rd-p .tile{transition:transform 1.4s cubic-bezier(.2,.9,.2,1)} .rd.enter .rd-p .tile{transform:scale(1.12)}
  .rd-in > *{transition:opacity .5s,transform .6s cubic-bezier(.2,.9,.2,1)} .rd.enter .rd-in > *{opacity:0;transform:translateY(16px)}
  .rd-k{transition-delay:.08s!important} #rdT{transition-delay:.14s!important} .rd-l{transition-delay:.2s!important} .rd-b{transition-delay:.26s!important}
  .calm .rd,.calm .rd *{transition:none!important}
  @media (prefers-reduced-motion:reduce){.rd,.rd *{transition:none!important}}
</style>
<script>
(function(){
  var NS = window.__NS, byUrl = {}, $ = function(i){ return document.getElementById(i); };
  function add(l){ (l || []).forEach(function(it){ byUrl[it.url] = it; }); }
  Object.keys(NS.news.categories).forEach(function(k){ add(NS.news.categories[k]); });
  Object.keys(NS.days).forEach(function(d){ add(NS.days[d].items); });
  var LBL = { gaming:"Jeux vidéo", food:"Resto rapide", store:"Magasins", tech:"Techno", movies:"Films", music:"Musique", sport:"Sport", cars:"Autos", canada:"Canada" };
  function el(tag, text){ var e = document.createElement(tag); e.textContent = text; return e; }
  var back = null;
  // full date and time the story came out, in the reader's own time zone
  function stamp(it){
    var t = Date.parse(it.iso || ""); if (!isFinite(t)) return it.date || "";
    var d = new Date(t), m = (Date.now() - t) / 6e4;
    var s = d.toLocaleDateString("fr-CA", { weekday:"long", month:"long", day:"numeric", year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric" }) +
      " à " + d.toLocaleTimeString("fr-CA", { hour:"numeric", minute:"2-digit" });
    return s + (m < 1 ? " (à l’instant)" : m < 60 ? " (il y a " + Math.floor(m) + " min)" : m < 1440 ? " (il y a " + Math.floor(m / 60) + " h)" : "");
  }
  function open(it){
    var r = NS.read[it.id], b = $("rdB"); back = document.activeElement;
    $("rdK").textContent = [LBL[it.category] || "", it.source || "", stamp(it)].filter(Boolean).join("  ·  ");
    $("rdP").innerHTML = window.tileHTML ? window.tileHTML(it) : "";
    $("rdT").textContent = it.title; $("rdL").textContent = it.what || ""; b.textContent = "";
    if (r && r.blocks.filter(function(x){ return x.t === "p"; }).length >= 2) {
      var ul = null;
      r.blocks.forEach(function(x){
        if (x.t !== "li") ul = null;
        if (x.t === "p" || x.t === "cap") b.appendChild(el("p", x.text));
        else if (x.t === "h") b.appendChild(el("h3", x.text));
        else if (x.t === "quote") b.appendChild(el("blockquote", x.text));
        else if (x.t === "li") { if (!ul) { ul = document.createElement("ul"); b.appendChild(ul); } ul.appendChild(el("li", x.text)); }
      });
    } else b.appendChild(el("p", "Ce site ne permet pas à Simon Site Searcher d’afficher la nouvelle au complet ici. Le résumé est plus haut; la nouvelle complète est sur la page d’origine plus bas.")).className = "rd-n";
    var s = $("rdS"); s.textContent = "Nouvelle de " + (it.source || "le Web") + (r && r.byline ? " · " + r.byline : "") + ". ";
    if (/^https:\\/\\//.test(it.url)) { var a = el("a", "Page d’origine ↗"); a.href = it.url; a.target = "_blank"; a.rel = "noopener noreferrer"; s.appendChild(a); }
    var R = $("rd"); clearTimeout(R._t); R.classList.remove("leave"); R.classList.add("enter"); R.hidden = false; R.scrollTop = 0;
    void R.offsetWidth; requestAnimationFrame(function(){ R.classList.remove("enter"); }); document.documentElement.classList.add("rd-open"); $("rdX").focus();
  }
  function close(){
    var R = $("rd"), calm = document.documentElement.classList.contains("calm") || matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.documentElement.classList.remove("rd-open"); if (back && back.focus) back.focus({ preventScroll:true });
    if (calm) { R.hidden = true; return; }
    R.classList.add("leave"); R._t = setTimeout(function(){ R.hidden = true; R.classList.remove("leave"); }, 260);
  }
  document.addEventListener("click", function(e){
    var a = e.target.closest && e.target.closest("a[data-read]"); if (!a) return;
    var it = byUrl[a.getAttribute("data-read")]; if (!it) return;
    e.preventDefault(); open(it);
  }, true);
  $("rdX").addEventListener("click", close);
  document.addEventListener("keydown", function(e){ if (e.key === "Escape" && !$("rd").hidden) close(); });
})();
</script>
`;
rep("</body>", reader + "</body>");

await fs.writeFile(P + "app.html", s);
console.log(`app.html: ${Math.round(s.length / 1024)} KB · ${news.total} stories · ${dates.length} days · ${Object.keys(reads).length} reader copies`);

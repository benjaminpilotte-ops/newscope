// Self-playtest for Last Mile: loads the game, looks at it, lets the autopilot work a shift at high speed,
// and checks that the whole loop works (offers → pickup → delivery → pay), plus errors, frame time, phone layout.
// Usage: node qgame.js [--out dir] [--secs 60]
const { chromium, devices } = require('playwright');
const fs = require('fs'), path = require('path');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = arg('--out', path.join(__dirname, 'qgame-out')); const SECS = +arg('--secs', 60);
const FILE = path.join(__dirname, 'index.html');
const THREE_DIR = '/tmp/claude-0/s/366910171147/scratchpad/three/node_modules/three/';
fs.mkdirSync(OUT, { recursive: true });
const problems = []; const bad = (m) => { problems.push(m); console.log('  ✗ ' + m); };
const ok = (m) => console.log('  ✓ ' + m);

async function open(browser, opts) {
  const ctx = await browser.newContext(opts);
  await ctx.route('https://cdn.jsdelivr.net/npm/three@0.160.1/**', (r) => { const f = THREE_DIR + new URL(r.request().url()).pathname.split('three@0.160.1/')[1]; r.fulfill({ contentType: 'application/javascript', body: fs.readFileSync(f, 'utf8') }); });
  await ctx.route('https://game.local/assets/**', (r) => r.fulfill({ body: fs.readFileSync(path.join(__dirname, new URL(r.request().url()).pathname)) }));
  await ctx.route('https://fonts.googleapis.com/**', (r) => r.fulfill({ contentType: 'text/css', body: '' }));
  await ctx.route('https://game.local/', (r) => r.fulfill({ contentType: 'text/html', body: fs.readFileSync(FILE, 'utf8') }));
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('https://game.local/'); await page.waitForTimeout(1500);
  return { ctx, page, errors };
}
const frameTime = (page) => page.evaluate(() => new Promise((res) => { const ts = []; let l = performance.now(); const f = (t) => { ts.push(t - l); l = t; if (ts.length < 120) requestAnimationFrame(f); else { ts.sort((a, b) => a - b); res({ p50: ts[60], p95: ts[114] }); } }; requestAnimationFrame(f); }));

(async () => {
  const t0 = Date.now();
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  // 1. desktop: menu, attract mode
  console.log('desktop');
  const d = await open(browser, { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  await d.page.screenshot({ path: path.join(OUT, '1-menu.png') });
  if (process.env.SLOWGPU !== '0') await d.page.evaluate(() => { window.__lmMaxDt = 0.6; });
  // this machine may render in software: compare against an empty three.js scene on the same machine
  const base = await d.page.evaluate(() => new Promise(async (res) => { const cv = document.createElement('canvas'); cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:99'; document.body.appendChild(cv); const T = await import('https://cdn.jsdelivr.net/npm/three@0.160.1/build/three.module.js'); const r = new T.WebGLRenderer({ canvas: cv, antialias: true }); r.setSize(innerWidth, innerHeight, false); const sc = new T.Scene(), cam = new T.PerspectiveCamera(); sc.add(new T.Mesh(new T.BoxGeometry(), new T.MeshNormalMaterial())); cam.position.z = 3; const ts = []; let l = performance.now(); const f = (t) => { r.render(sc, cam); ts.push(t - l); l = t; if (ts.length < 60) requestAnimationFrame(f); else { ts.sort((a, b) => a - b); r.dispose(); cv.remove(); res(ts[30]); } }; requestAnimationFrame(f); }));
  console.log(`  · empty three.js scene on this machine: ${base.toFixed(0)} ms/frame`);
  const slow = (ft) => ft.p50 > Math.max(40, base * 1.6);
  await d.page.waitForTimeout(1500);
  const ft0 = await frameTime(d.page); slow(ft0) ? bad(`menu frame ${ft0.p50.toFixed(0)} ms`) : ok(`menu frame p50 ${ft0.p50.toFixed(0)} ms`);
  const info = await d.page.evaluate(() => ({ lots: __lm.city.lots.length, rest: __lm.city.rest.length, doors: __lm.city.doors.length, hubs: __lm.city.hubs.length }));
  info.rest >= 8 ? ok(`city: ${info.lots} buildings, ${info.rest} restaurants, ${info.doors} addresses`) : bad(`only ${info.rest} restaurants`);
  // routes reachable everywhere
  const rt = await d.page.evaluate(() => { let worst = 0, fails = 0; for (const q of __lm.city.doors.slice(0, 120)) { const r = __lm.route(37, 37, q); if (!isFinite(r.len) || r.pts.length < 2) fails++; worst = Math.max(worst, r.len); } return { fails, worst }; });
  rt.fails ? bad(`${rt.fails} addresses unreachable`) : ok(`routes found to all sampled addresses (longest ${rt.worst.toFixed(0)} m)`);
  // 2. real keyboard play: start, accept, ride forward
  await d.page.click('#bStart'); await d.page.waitForTimeout(400);
  const playing = await d.page.evaluate(() => __lm.S.mode); playing === 'play' ? ok('Start shift works') : bad('Start shift did not start: ' + playing);
  await d.page.keyboard.down('KeyW'); await d.page.waitForTimeout(2500);
  const v = await d.page.evaluate(() => __lm.S.v); v > 4 ? ok(`W accelerates (${(v * 3.6).toFixed(0)} km/h)`) : bad(`W barely moves the bike (${v.toFixed(1)} m/s)`);
  const h0 = await d.page.evaluate(() => __lm.S.h); await d.page.keyboard.down('KeyA'); await d.page.waitForTimeout(600); await d.page.keyboard.up('KeyA');
  const h1 = await d.page.evaluate(() => __lm.S.h); Math.abs(h1 - h0) > 0.3 ? ok('A steers') : bad('A does not steer');
  await d.page.keyboard.up('KeyW'); await d.page.keyboard.down('Space'); await d.page.waitForTimeout(1500); await d.page.keyboard.up('Space');
  const vb = await d.page.evaluate(() => __lm.S.v); vb < 0.5 ? ok('Space brakes to a stop') : bad(`brake leaves ${vb.toFixed(1)} m/s`);
  await d.page.waitForTimeout(1500);
  const offers = await d.page.evaluate(() => __lm.S.offers.length); offers ? ok(`${offers} order offer(s) on the phone`) : bad('no offers after 4 s');
  if (offers) { await d.page.click('[data-acc="0"]'); await d.page.waitForTimeout(300); const n = await d.page.evaluate(() => __lm.S.orders.length); n === 1 ? ok('clicking Accept takes the order') : bad('Accept button did nothing'); }
  await d.page.screenshot({ path: path.join(OUT, '2-ride.png') });
  const ft1 = await frameTime(d.page); slow(ft1) ? bad(`ride frame ${ft1.p50.toFixed(0)} ms`) : ok(`ride frame p50 ${ft1.p50.toFixed(0)} ms, p95 ${ft1.p95.toFixed(0)} ms`);
  // 3. autopilot works the shift fast
  await d.page.evaluate(() => { window.__lmBot = true; __lm.S.bot = true; window.__lmSpeed = 5; });
  let shots = 0; const end = Date.now() + SECS * 1000;
  while (Date.now() < end) { await d.page.waitForTimeout(5000); const s = await d.page.evaluate(() => ({ t: __lm.S.t, done: __lm.S.done, cash: __lm.S.cash, mode: __lm.S.mode, batt: __lm.S.batt })); process.stdout.write(`  … game ${s.t.toFixed(0)} min, ${s.done} delivered, $${s.cash.toFixed(2)}, battery ${s.batt.toFixed(0)}%\r`); if (shots < 3 && s.t > 60 * (shots + 1) + 30) await d.page.screenshot({ path: path.join(OUT, `3-shift-${++shots}.png`) }); if (s.mode !== 'play') break; }
  console.log('');
  const res = await d.page.evaluate(() => ({ done: __lm.S.done, cash: __lm.S.cash, t: __lm.S.t, crashes: __lm.S.crashes, fines: __lm.S.fines }));
  res.done >= 1 ? ok(`autopilot delivered ${res.done} orders in ${res.t.toFixed(0)} game-minutes ($${res.cash.toFixed(2)}, ${res.crashes} crashes, $${res.fines} fines)`) : bad(`autopilot finished ${res.done} deliveries in ${res.t.toFixed(0)} game-minutes`);
  // night look
  await d.page.evaluate(() => { __lm.S.t = Math.max(__lm.S.t, 200); __lm.S.rainStart = 0; __lm.S.rainLen = 9999; }); await d.page.waitForTimeout(3000);
  await d.page.screenshot({ path: path.join(OUT, '4-night-rain.png') });
  // end screen
  await d.page.evaluate(() => { window.__lmBot = false; __lm.endShift(); }); await d.page.waitForTimeout(300);
  const endShown = await d.page.isVisible('#end'); endShown ? ok('end-of-shift summary shows') : bad('summary missing');
  await d.page.screenshot({ path: path.join(OUT, '5-summary.png') });
  d.errors.length ? bad('desktop JS errors: ' + [...new Set(d.errors)].slice(0, 3).join(' | ')) : ok('no JS errors on desktop');
  // 4. phone
  console.log('phone');
  const p = await open(browser, { ...devices['iPhone 13'] });
  await p.page.screenshot({ path: path.join(OUT, '6-phone-menu.png') });
  await p.page.evaluate(() => { window.__lmMaxDt = 0.6; });
  await p.page.tap('#bStart'); await p.page.waitForTimeout(2500);
  const lay = await p.page.evaluate(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(); const ov = (a, b) => !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top); const st = r('#stats'), mp = r('#map'), ph = r('#phone'); const tb = document.querySelector('#touch'); return { touch: getComputedStyle(tb).display, statsMap: ov(st, mp), wide: document.documentElement.scrollWidth > innerWidth + 1, phoneBottom: ph.bottom, h: innerHeight }; });
  lay.touch === 'flex' ? ok('touch controls shown on phone') : bad('no touch controls on phone');
  lay.statsMap ? bad('stats card overlaps the minimap on phone') : ok('HUD cards do not overlap');
  lay.wide && bad('page wider than the phone screen');
  // hold the go button with a real touch
  const go = await p.page.$('#touch .go'); const bb = await go.boundingBox();
  const topEl = await p.page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e && (e.id || e.className || e.tagName); }, [bb.x + bb.width / 2, bb.y + bb.height / 2]);
  if (topEl !== 'go') bad('something covers the ▲ button: ' + topEl);
  const cdp = await p.ctx.newCDPSession(p.page); await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: bb.x + bb.width / 2, y: bb.y + bb.height / 2 }] });
  await p.page.waitForTimeout(1800); const pv = await p.page.evaluate(() => __lm.S.v); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  pv > 3 ? ok(`holding ▲ rides (${(pv * 3.6).toFixed(0)} km/h)`) : bad('touch ▲ does not ride');
  await p.page.screenshot({ path: path.join(OUT, '7-phone-ride.png') });
  p.errors.length ? bad('phone JS errors: ' + [...new Set(p.errors)].slice(0, 3).join(' | ')) : ok('no JS errors on phone');
  await browser.close();
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify({ problems, res, ft0, ft1, info }, null, 2));
  console.log(`\nqgame: ${problems.length} problem(s), ${((Date.now() - t0) / 1000).toFixed(0)} s · screenshots in ${OUT}`);
  process.exit(problems.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });

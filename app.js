'use strict';
(async () => {
const $ = id => document.getElementById(id), { Route, Tracker, Net, sunset, pointNo, duskLevel, pastPace, KX, KY } = Engine;
const LS = { get(k) { try { return JSON.parse(localStorage.getItem('bh.' + k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem('bh.' + k, JSON.stringify(v)); return true; } catch { return false; } }, del(k) { try { localStorage.removeItem('bh.' + k); } catch {} } };
const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)), to64 = u => btoa(String.fromCharCode(...u));

/* ── 자료 열기 ── */
const gunzip = async buf => JSON.parse(await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
async function openData() {
  const inl = $('inline-data'); if (inl) return gunzip(b64(inl.textContent.trim()));
  const r = await fetch('data.enc'); if (!r.ok) throw Error('지도 자료를 받지 못했어요. 인터넷에 연결하고 다시 열어 주세요.');
  const u = new Uint8Array(await r.arrayBuffer()), salt = u.slice(0, 16), iv = u.slice(16, 28), body = u.slice(28);
  const dec = async raw => { const k = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']); return crypto.subtle.decrypt({ name: 'AES-GCM', iv }, k, body); };
  const sid = to64(salt), saved = LS.get('key');
  if (saved && saved.s === sid) { try { return await gunzip(await dec(b64(saved.k))); } catch {} }
  $('lock').hidden = false;
  return new Promise(ok => $('lf').onsubmit = async e => {
    e.preventDefault(); const pw = $('lp').value.replace(/\D/g, ''); $('lerr').textContent = '여는 중이에요';
    try {
      const m = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
      const raw = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600000 }, m, 256));
      const d = await gunzip(await dec(raw)); LS.set('key', { s: sid, k: to64(raw) }); $('lock').hidden = true; $('lp').blur(); ok(d);
    } catch { $('lerr').textContent = '비밀번호가 달라요. 숫자 12자리를 다시 확인해 주세요.'; }
  });
}
let D;
try { D = await openData(); } catch (e) { $('cname').textContent = e.message || '자료를 열지 못했어요'; return; }

/* ── 지도 ── */
const cv = $('map'), cx = cv.getContext('2d'), off = document.createElement('canvas'), ox = off.getContext('2d');
const MW = (D.E - D.W) * KX, MH = (D.N - D.S) * KY, X = lon => (lon - D.W) * KX, Y = lat => (D.N - lat) * KY;
const path = (arrs, sk = 0) => { const p = new Path2D(); for (const a of arrs) { let x = a[sk], y = a[sk + 1]; p.moveTo(x * 1e-5 * KX, y * 1e-5 * KY); for (let i = sk + 2; i < a.length; i += 2) { x += a[i]; y += a[i + 1]; p.lineTo(x * 1e-5 * KX, y * 1e-5 * KY); } } return p; };
const net = k => { const o = D.roads[['trail', 'foot', 'minor', 'major', 'closed'][k]].slice(); D.net.f.forEach((f, i) => { if ((f & 7) === k && !(f & 16)) o.push(D.net.g[i]); }); return path(o); };
const P = { trail: net(0), foot: net(1), minor: net(2), major: net(3), closed: net(4), water: path(D.water), wpoly: path(D.wpoly), c20: path(D.cont.filter(c => c[0] % 100), 1), c100: path(D.cont.filter(c => !(c[0] % 100)), 1) };
const shade = new Image(); shade.onload = () => { dirty = true; draw(); }; shade.src = D.shade;
let vw = 0, vh = 0, dpr = 1, V = { x: MW / 2, y: MH / 2, k: 0.05, r: 0 }, B = null, dirty = true, raf = 0, moving = 0;
const kmin = () => Math.min(vw / MW, vh / MH) * 0.8, KMAX = 1.6;
function clampV() { V.k = Math.max(kmin(), Math.min(KMAX, V.k)); V.x = Math.max(0, Math.min(MW, V.x)); V.y = Math.max(0, Math.min(MH, V.y)); }
function renderBase() {
  /* 지도를 돌릴 때는 어느 각도에서도 화면을 덮게 정사각형으로 그린다 */
  const M = 0.35, sq = Math.hypot(vw, vh) * 1.35, cw = V.r ? sq : vw * (1 + 2 * M), ch = V.r ? sq : vh * (1 + 2 * M), bd = Math.min(dpr, Math.sqrt(14e6 / (cw * ch))), w = Math.round(cw * bd), h = Math.round(ch * bd);
  if (off.width !== w || off.height !== h) { off.width = w; off.height = h; }
  const k = V.k * bd, c = ox; c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#e4e8da'; c.fillRect(0, 0, w, h);
  c.setTransform(k, 0, 0, k, w / 2 - V.x * k, h / 2 - V.y * k);
  if (shade.complete && shade.naturalWidth) c.drawImage(shade, 0, 0, MW, MH);
  const st = (p, col, px, dash) => { c.strokeStyle = col; c.lineWidth = px * bd / k; c.setLineDash(dash ? dash.map(v => v * bd / k) : []); c.stroke(p); };
  c.lineJoin = c.lineCap = 'round'; const z = V.k;
  if (z > 0.09) st(P.c20, '#8a754a33', 0.8);
  st(P.c100, z > 0.09 ? '#8a754a77' : '#8a754a44', 1);
  c.fillStyle = '#9cc6dc'; c.fill(P.wpoly); st(P.water, '#6fa9c6', z > 0.15 ? 1.6 : 1);
  if (z > 0.07) { st(P.minor, '#c5c7bd', z > 0.25 ? 4 : 1.6); if (z > 0.25) st(P.minor, '#fff', 2.6); }
  st(P.major, '#b9bcae', z > 0.15 ? 5.5 : 2.6); st(P.major, '#fff', z > 0.15 ? 3.8 : 1.4);
  if (z > 0.13) st(P.foot, '#a18d6b', 1, [2, 3]);
  if (z > 0.1) st(P.closed, '#6b6b6b88', 1, [1.5, 4]);
  st(P.trail, '#fbfbf6cc', z > 0.15 ? 3.4 : 0); st(P.trail, '#6d4f27', z > 0.15 ? 1.6 : 0.8, z > 0.15 ? [5, 3] : null);
  B = { x: V.x, y: V.y, k: V.k, cw, ch }; dirty = false;
}
/* V.r은 지도를 돌린 각도(라디안). 북쪽이 위면 0 */
let cr = 1, sr = 0; const spin = r => { r -= Math.round(r / (2 * Math.PI)) * 2 * Math.PI; if (Math.abs(r) < 1e-4) r = 0; V.r = r; cr = Math.cos(r); sr = Math.sin(r); };
const sx = (x, y) => ((x - V.x) * cr - (y - V.y) * sr) * V.k + vw / 2, sy = (x, y) => ((x - V.x) * sr + (y - V.y) * cr) * V.k + vh / 2;
/* 화면에서 잰 거리 → 지도 거리 */
const ux = (dx, dy) => (dx * cr + dy * sr) / V.k, uy = (dx, dy) => (dy * cr - dx * sr) / V.k;
function draw() { if (!raf) raf = requestAnimationFrame(paint); }
function strokeRoute(c, a, b, col, w, dash) { c.beginPath(); for (let i = a; i <= b; i++) { const x = sx(route.x[i], route.y[i]), y = sy(route.x[i], route.y[i]); i === a ? c.moveTo(x, y) : c.lineTo(x, y); } c.strokeStyle = col; c.lineWidth = w; c.setLineDash(dash || []); c.stroke(); c.setLineDash([]); }
/* 완만 · 조금 가파름 · 가파름 (비교 페이지와 같은 색) */
const LV = ['#2fa24a', '#f5b400', '#e0301e'];
function strokeGrade(c, a, b, w, dash) { c.lineCap = dash ? 'butt' : 'round'; for (const g of route.grade) { const i = Math.max(a, g[0]), j = Math.min(b, g[1]); if (i >= j) continue; c.lineDashOffset = dash ? route.s[i] * V.k : 0; strokeRoute(c, i, j, LV[g[2]], w, dash); } c.lineDashOffset = 0; c.lineCap = 'round'; }
function paint() {
  raf = 0; if (!vw) return; clampV();
  if (dirty || !B || (!moving && (B.k !== V.k || (V.r ? Math.hypot(B.x - V.x, B.y - V.y) * V.k + Math.hypot(vw, vh) / 2 > Math.min(B.cw, B.ch) / 2 : Math.abs(B.x - V.x) * V.k + vw / 2 > B.cw / 2 || Math.abs(B.y - V.y) * V.k + vh / 2 > B.ch / 2)))) renderBase();
  const c = cx; c.setTransform(dpr, 0, 0, dpr, 0, 0); c.fillStyle = '#e4e8da'; c.fillRect(0, 0, vw, vh);
  const r = V.k / B.k, w = B.cw * r, h = B.ch * r;
  c.save(); c.translate(sx(B.x, B.y), sy(B.x, B.y)); c.rotate(V.r); c.drawImage(off, -w / 2, -h / 2, w, h); c.restore();
  c.lineJoin = c.lineCap = 'round';
  const boxes = [], hit = b => boxes.some(q => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1]);
  const label = (txt, x, y, o = {}) => {
    if (x < -60 || y < -20 || x > vw + 60 || y > vh + 20) return; const fs = o.fs || 12; c.font = `${o.wt || 600} ${fs}px -apple-system,"Apple SD Gothic Neo","Noto Sans KR",sans-serif`;
    const tw = c.measureText(txt).width, b = [x - tw / 2 - 3, y - fs - 9, x + tw / 2 + 3, y - 4]; if (hit(b)) return false; boxes.push(b);
    c.textAlign = 'center'; c.lineWidth = 3.5; c.strokeStyle = '#fbfbf6e6'; c.strokeText(txt, x, y - 8); c.fillStyle = o.col || '#1d2b26'; c.fillText(txt, x, y - 8); return true; };
  /* 걸어온 길. 왕복 코스를 내려갈 때는 남은 길의 색이 보이도록 아래에 깐다 */
  const trail = () => { if (track.length > 1) { c.beginPath(); track.forEach((q, i) => { const x = sx(q[0], q[1]), y = sy(q[0], q[1]); i && !q[2] ? c.lineTo(x, y) : c.moveTo(x, y); }); c.strokeStyle = '#1769e0'; c.lineWidth = 3; c.stroke(); } };
  const under = route && trk && trk.p != null && route.seg(trk.p) >= route.summit;
  if (route) {
    if (ret) { const r1 = route; route = orig.route; strokeRoute(c, 0, route.n - 1, '#5d6660aa', 3); route = r1; }
    /* 테두리는 평소 짙은 색, 산행 중에 바꾼 길은 보라색. 지나온 길을 먼저 그려야 왕복 코스에서 남은 길이 덮이지 않는다 */
    const n = route.n - 1, i0 = trk && trk.p != null ? route.seg(trk.p) : 0, est = route.c.off ? [11, 6] : null; strokeRoute(c, 0, n, '#fff', ret ? 11 : 9.5); strokeRoute(c, 0, n, ret ? '#7a2fb0' : '#1d2b26', ret ? 9 : 7.5);
    if (i0 > 0) strokeRoute(c, 0, i0, '#a3aea8', 5);
    if (under) { trail(); strokeRoute(c, i0, n, ret ? '#7a2fb0' : '#1d2b26', ret ? 9 : 7.5); }
    if (est) strokeRoute(c, i0, n, '#fff', 5); strokeGrade(c, i0, n, 5, est);
    for (const u of [...route.unsure, ...route.unknown]) { const a = Math.max(i0, u[0]); if (a >= u[1]) continue; strokeRoute(c, a, u[1], '#fff', 5); strokeGrade(c, a, u[1], 5, [4, 6]); }
    if (V.k > 0.08) { /* 진행 방향 화살표 */
      const gap = 90 / V.k; c.fillStyle = '#fff';
      /* 왕복 코스는 지금 가는 쪽 화살표만 */ const ob = !ret && /^(out|ob)$/.test(route.c.mode), sm = route.s[route.summit], lo = ob && under ? sm : 0, hi = ob && !under ? sm : route.L;
      for (let s = lo + gap / 2; s < hi; s += gap) { const i = route.seg(s), x = sx(route.at(route.x, s), route.at(route.y, s)), y = sy(route.at(route.x, s), route.at(route.y, s)); if (x < 0 || y < 0 || x > vw || y > vh) continue; const a = Math.max(0, i - 1), b = Math.min(n, i + 2); c.save(); c.translate(x, y); c.rotate(V.r + Math.atan2(route.y[b] - route.y[a], route.x[b] - route.x[a])); c.beginPath(); c.moveTo(4, 0); c.lineTo(-2.5, -3.2); c.lineTo(-2.5, 3.2); c.fill(); c.restore(); } }
  }
  if (!under) trail();
  if (route) {
    const seen = new Set();
    const dot = (p, col, rad) => { const x = sx(route.x[p.i], route.y[p.i]), y = sy(route.x[p.i], route.y[p.i]); c.beginPath(); c.arc(x, y, rad, 0, 7); c.fillStyle = col; c.fill(); c.lineWidth = 2; c.strokeStyle = '#fff'; c.stroke(); return [x, y]; };
    const same = Math.hypot(route.x[0] - route.x[route.n - 1], route.y[0] - route.y[route.n - 1]) < 120;
    let q = dot({ i: 0 }, '#17694a', 7); label(ret ? route.pts[0].name : same ? '출발·도착' : '출발', q[0], q[1], { col: '#17694a', wt: 800, fs: 13 });
    if (!same) { q = dot({ i: route.n - 1 }, '#1d2b26', 7); label(ret ? '출발점' : '도착', q[0], q[1], { wt: 800, fs: 13 }); }
    for (const p of [...route.pts].sort((a, b) => (b.k === 'k') - (a.k === 'k'))) { if (p.i < 3 || p.i > route.n - 4 || seen.has(p.name)) continue; seen.add(p.name); const x = sx(route.x[p.i], route.y[p.i]), y = sy(route.x[p.i], route.y[p.i]);
      if (p.k === 'k') { c.beginPath(); c.moveTo(x, y - 7); c.lineTo(x + 7, y + 5); c.lineTo(x - 7, y + 5); c.closePath(); c.fillStyle = '#1d2b26'; c.fill(); c.lineWidth = 1.5; c.strokeStyle = '#fff'; c.stroke(); } else dot(p, '#1d2b26', 4);
      if (p.k === 'k' || V.k > 0.07) label(p.name, x, y, { fs: p.k === 'k' ? 14 : 12.5, wt: 700 }); }
    if (V.k > 0.16) for (const s of route.c.S) { const g = { TOILET: ['화장실', '#3d5a80'], SPRING: ['약수', '#1769a0'], SHELTER: ['대피소', '#17694a'] }[s[1]]; if (!g) continue; const x = sx(X(s[3]), Y(s[2])), y = sy(X(s[3]), Y(s[2])); c.beginPath(); c.arc(x, y, 3.5, 0, 7); c.fillStyle = g[1]; c.fill(); label(g[0], x, y, { fs: 11, col: g[1] }); }
  }
  if (V.k > 0.06) for (const l of D.lab) { const x = sx(X(l[2]), Y(l[1])), y = sy(X(l[2]), Y(l[1])); if (label(/^[A-Z]/.test(l[0]) ? '문필봉' : l[0] + (l[3] && V.k > 0.14 ? ` ${l[3]}` : ''), x, y, { fs: 11.5, col: '#4b4030' })) { c.beginPath(); c.moveTo(x, y - 4); c.lineTo(x + 4, y + 3); c.lineTo(x - 4, y + 3); c.fillStyle = '#4b4030'; c.fill(); } }
  if (trk && route.turns && trk.joined && !trk.done && V.k > 0.12) { /* 가까운 갈림길의 가지 말 길 */
    for (const T of route.turns.filter(q => q.e > trk.p - 15 && q.s < trk.p + 500).slice(0, 3)) for (const w of T.wrong) { const x = sx(w.x, w.y), y = sy(w.x, w.y); c.beginPath(); c.arc(x, y, 8, 0, 7); c.fillStyle = '#fff'; c.fill(); c.strokeStyle = '#b3210f'; c.lineWidth = 2; c.stroke(); c.lineWidth = 2.6; c.beginPath(); c.moveTo(x - 4, y - 4); c.lineTo(x + 4, y + 4); c.moveTo(x + 4, y - 4); c.lineTo(x - 4, y + 4); c.stroke(); } }
  if (me) {
    const x = sx(me.x, me.y), y = sy(me.x, me.y), ra = me.acc * V.k;
    if (trk && trk.off && trk.near) { c.beginPath(); c.moveTo(x, y); c.lineTo(sx(route.at(route.x, trk.near.s), route.at(route.y, trk.near.s)), sy(route.at(route.x, trk.near.s), route.at(route.y, trk.near.s))); c.strokeStyle = '#fff'; c.lineWidth = 6; c.stroke(); c.strokeStyle = '#1769e0'; c.lineWidth = 3; c.setLineDash([6, 6]); c.stroke(); c.setLineDash([]); }
    if (ra > 10) { c.beginPath(); c.arc(x, y, ra, 0, 7); c.fillStyle = '#1769e022'; c.fill(); c.lineWidth = 1; c.strokeStyle = '#1769e066'; c.stroke(); }
    /* 내 위치: 앞쪽을 가리키는 화살표. 방향을 아직 모르면 동그라미 */
    const col = Date.now() - me.at > 30e3 && !sim ? '#7d8a94' : '#1769e0';
    if (head != null) { c.save(); c.translate(x, y); c.rotate(head * Math.PI / 180 + V.r); const g = c.createRadialGradient(0, 0, 10, 0, 0, 62); g.addColorStop(0, '#1769e08c'); g.addColorStop(1, '#1769e000'); c.fillStyle = g; c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, 62, -2.0, -1.14); c.fill();
      c.beginPath(); c.moveTo(0, -20); c.lineTo(15, 15); c.lineTo(0, 7); c.lineTo(-15, 15); c.closePath(); c.lineJoin = 'round'; c.lineWidth = 8; c.strokeStyle = '#1d2b2640'; c.stroke(); c.lineWidth = 6; c.strokeStyle = '#fff'; c.stroke(); c.fillStyle = col; c.fill(); c.restore(); }
    else { c.beginPath(); c.arc(x, y, 9, 0, 7); c.fillStyle = col; c.fill(); c.lineWidth = 3; c.strokeStyle = '#fff'; c.stroke(); }
  }
  $('ndl').style.transform = `rotate(${V.r}rad)`;
  const m = [50, 100, 200, 500, 1000, 2000, 5000].find(v => v * V.k > 48) || 5000; $('scale').style.width = m * V.k + 'px'; $('scale').textContent = m < 1000 ? m + 'm' : m / 1000 + 'km';
}
/* 정보 칸 접기. 가로 화면은 정보 칸이 옆에 있어서 접지 않는다 */
let folded = LS.get('fold') !== false;
function setFold(v) { if (v != null) folded = v; const side = matchMedia('(min-width:820px) and (orientation:landscape),(max-height:480px)').matches, f = folded && !side; document.body.classList.toggle('fold', f); $('fold').lastElementChild.textContent = f ? '펼치기' : '지도 넓게'; $('fold').setAttribute('aria-expanded', !f); }
function toggleFold(v) { if (v === folded) return; setFold(v); LS.set('fold', v); resize(); if (!going) fit(); }
function resize() { const wide = innerWidth > innerHeight; document.body.classList.toggle('short', !wide && innerHeight < 720 || wide && innerHeight < 480); setFold(); const r = $('mapbox').getBoundingClientRect(); if (!r.width) return; const first = !vw; vw = r.width; vh = r.height; dpr = Math.min(3, devicePixelRatio || 1); cv.width = vw * dpr; cv.height = vh * dpr; dirty = true; if (first) { fit(); if (going) { follow = true; ui(); } } else { if (follow && me) center(); draw(); } profile(); }
function fit() {
  spin(0);
  let a = [0, 0, MW, MH]; if (route) a = [Math.min(...route.x), Math.min(...route.y), Math.max(...route.x), Math.max(...route.y)];
  const sh = document.body.classList.contains('short'), t = sh ? 74 : 110, b = 30, w = vw - (sh ? 96 : 110), h = vh - t - b; V.k = Math.min(w / Math.max(200, a[2] - a[0]), h / Math.max(200, a[3] - a[1]), 0.6);
  V.x = (a[0] + a[2]) / 2 + 16 / V.k; V.y = (a[1] + a[3]) / 2 - (t - b) / 2 / V.k; follow = false; glide = null; ui(); draw(); if (going) comeBack();
}
/* 손가락 조작 */
const ptr = new Map(); let settle = 0;
const mid = () => { const a = [...ptr.values()]; return a.length > 1 ? { x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2, d: Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) } : { ...a[0], d: 0 }; };
const zoomAt = (px, py, f) => {
  if (follow && me) { glide = null; V.k = Math.max(0.12, Math.min(KMAX, V.k * f)); byHand(); camera(V.k, V.r, midY()); return; }
  const a = px - vw / 2, b = py - vh / 2, wx = V.x + ux(a, b), wy = V.y + uy(a, b); V.k = Math.max(kmin(), Math.min(KMAX, V.k * f)); V.x = wx - ux(a, b); V.y = wy - uy(a, b); };
const xy = e => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
const rest = () => { clearTimeout(settle); settle = setTimeout(() => { moving = 0; draw(); }, 140); };
let last = null, tap = null;
cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); ptr.set(e.pointerId, xy(e)); last = mid(); moving = 1; if (ptr.size === 1) { const q = xy(e), n = Date.now(); if (tap && n - tap.t < 300 && Math.hypot(q.x - tap.x, q.y - tap.y) < 30) { zoomAt(q.x, q.y, 2); draw(); tap = null; } else tap = { ...q, t: n }; } });
cv.addEventListener('pointermove', e => { if (!ptr.has(e.pointerId)) return; ptr.set(e.pointerId, xy(e)); const m = mid();
  /* 따라가는 중에 두 손가락으로 벌리면 내 위치를 두고 확대만 한다 */ if (follow && me && m.d && last.d) { zoomAt(0, 0, m.d / last.d); last = m; draw(); return; }
  if (Math.hypot(m.x - last.x, m.y - last.y) > 0.5 && follow) { follow = false; ui(); } { const a = m.x - last.x, b = m.y - last.y; V.x -= ux(a, b); V.y -= uy(a, b); } if (m.d && last.d) zoomAt(m.x, m.y, m.d / last.d); last = m; draw(); });
for (const t of ['pointerup', 'pointercancel']) cv.addEventListener(t, e => { ptr.delete(e.pointerId); if (ptr.size) last = mid(); else { rest(); comeBack(); } });
cv.addEventListener('wheel', e => { e.preventDefault(); const q = xy(e); moving = 1; zoomAt(q.x, q.y, Math.exp(-e.deltaY * 0.0016)); draw(); rest(); comeBack(); }, { passive: false });

/* 지형 높이(m) */
const DEM = new Int16Array(b64(D.dem.d).buffer);
function elev(x, y) { const u = Math.max(0, Math.min(D.dem.w - 1.001, x / KX * 3600)), v = Math.max(0, Math.min(D.dem.h - 1.001, y / KY * 3600)), i = v | 0, j = u | 0, a = v - i, b = u - j, w = D.dem.w, k = i * w + j; return DEM[k] * (1 - a) * (1 - b) + DEM[k + 1] * (1 - a) * b + DEM[k + w] * a * (1 - b) + DEM[k + w + 1] * a * b; }

/* ── 상태 ── */
let route = null, trk = null, me = null, head = null, follow = false, track = [], sim = null, watch = null, wake = null, wantWake = false, going = false, gerr = '', audio = null, viewing = false, saved0 = false, ret = null, orig = null, hc = null, stat = null, dusk = 0, duskSeen = 0, nav = LS.get('nav') !== false;
const newStat = () => ({ dist: 0, up: 0, ref: null, gap: 0, ex: [0, 0], t0: 0, t1: 0 });
const km = m => m < 995 ? `${Math.round(m / 10) * 10}<i>m</i>` : `${(m / 1000).toFixed(1)}<i>km</i>`, kmt = m => km(m).replace(/<\/?i>/g, '');
const hm = m => { m = Math.max(0, Math.round(m)); return m < 60 ? `${m}<i>분</i>` : `${Math.floor(m / 60)}<i>시간</i> ${m % 60}<i>분</i>`; }, hmt = m => hm(m).replace(/<\/?i>/g, '').replace(/ 0분$/, '');
const clock = d => `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`, mclock = m => `${Math.floor(m / 60)}:${String(Math.floor(m % 60)).padStart(2, '0')}`;
const now = () => sim ? sim.now : Date.now();
let tt; const toast = s => { const e = $('toast'); e.textContent = s; e.classList.remove('off'); clearTimeout(tt); tt = setTimeout(() => e.classList.add('off'), 4500); };
function beep(n = 3) { if (navigator.vibrate) navigator.vibrate([300, 120, 300]); if (!audio) return; try { audio.resume(); for (let i = 0; i < n; i++) { const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * 0.32; o.frequency.value = 880; g.gain.setValueAtTime(0.4, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.25); o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.26); } } catch {} }
function setCourse(id, rev) { const c = D.courses.find(q => q.id === id) || D.courses[0]; route = new Route(c, D, !!rev, D.K); LS.set('course', { id: c.id, rev: !!rev }); if (location.hash && location.hash !== '#' + c.id) { try { history.replaceState(null, '', '#' + c.id); } catch {} } if (viewing) { viewing = false; track = []; } $('cname').textContent = c.name + (rev ? ' · 반대로' : ''); if (vw) fit(); ui(); profile(); }
function save() { if (going && !sim) LS.set('hike', { id: hc.id, rev: hc.rev, trk: trk.save(), ret, otrk: ret && orig.trk.save(), track: track.slice(-6000).map(q => [Math.round(q[0]), Math.round(q[1]), q[2] ? 1 : 0, Math.round(q[4] / 1e3), Math.round(q[3] / 1e3)]), stat, dusk, duskSeen, at: Date.now() }); }

const DIR = ['북', '북동', '동', '남동', '남', '남서', '서', '북서'];
const turnIcon = a => { const r = a * Math.PI / 180, x = 24 + 17 * Math.sin(r), y = 25 - 17 * Math.cos(r), h = b => `${(x - 9 * Math.sin(r + b)).toFixed(1)} ${(y + 9 * Math.cos(r + b)).toFixed(1)}`; return `<path d="M24 44V25L${x.toFixed(1)} ${y.toFixed(1)}M${h(0.7)}L${x.toFixed(1)} ${y.toFixed(1)}L${h(-0.7)}"/>`; };
function ui() {
  $('bme').classList.toggle('on', follow); document.body.classList.toggle('going', going); $('offp').hidden = going || !saved0; if (!route) return;
  $('blog').hidden = going; $('bsend').hidden = !going && !me;
  $('est').textContent = !going && route.c.off ? '점선은 추정 위치예요. 현장 표지판을 먼저 따르세요.' : '';
  $('r0').hidden = going; $('r1').hidden = !going; $('brev').hidden = /^(out|ob)$/.test(route.c.mode); $('pick').querySelector('span').hidden = going;
  const g = $('gps'); g.hidden = !going && !me && !gerr; const old = me && !sim && Date.now() - me.at > 30e3;
  g.className = gerr || !me || me.acc > 50 || old ? 'bad' : '';
  g.textContent = sim ? '시험 걷기 · 60배 빠르게' : gerr || (!me ? 'GPS 찾는 중' : old ? `마지막 위치 ${Math.round((Date.now() - me.at) / 60e3) || 1}분 전` : `GPS 오차 약 ${Math.round(me.acc)}m`);
  const set = (i, l, v) => { $('l' + i).textContent = l; $('n' + i).innerHTML = v; }, ss = sunset(new Date(now()));
  if (!going || !trk || !trk.joined) {
    set(1, '전체 거리', km(route.L)); const pb = going ? trk.base : pastPace(logs()), TT = route.T * pb; set(2, pb === 1 ? '예상 시간' : '내 속도 예상', hm(TT)); set(3, '오르막', `${Math.round(route.up[route.n - 1] / 10) * 10}<i>m</i>`);
    $('next').textContent = going ? (trk.d != null ? `코스까지 ${kmt(trk.d)} 남았어요` : '내 위치를 찾고 있어요') : `${route.pts[0].name}에서 출발`;
    const late = new Date(now()), lim = ss - TT - 60; 
    $('note').innerHTML = going ? '코스에 들어서면 남은 거리와 시간이 시작돼요.' : lim > 0 ? `오늘 일몰 ${mclock(ss)}. 1시간 여유를 두려면 ${mclock(lim)} 전에 출발하세요.` : `오늘 일몰 ${mclock(ss)}.`;
    if (!going && route.c.off) $('note').innerHTML += ' <span class="w">코스 선은 공식 경유지를 등산로 지도로 이은 추정이에요. 현장 표지판을 먼저 따르세요.</span>';
    $('banner').hidden = true; $('dusk').hidden = true; $('bswap').hidden = true; return;
  }
  const f = trk.info(), eta = new Date(now() + f.min * 60e3), em = eta.getHours() * 60 + eta.getMinutes() + (eta.toDateString() !== new Date(now()).toDateString() ? 1440 : 0);
  set(1, '남은 거리', km(f.left)); set(2, '남은 시간', hm(f.min)); set(3, '도착 예상', clock(eta));
  if (trk.done && !trk.opened) { trk.opened = true; setFold(false); } /* 도착하면 끝내기가 보이게 펼친다 */
  if (trk.done) { $('next').textContent = '도착했어요. 수고하셨어요!'; $('note').textContent = `걸린 시간 ${hmt(((trk.tDone || trk.tm) - (stat.t0 || trk.t0)) / 60e3)}. 끝내기를 누르면 기록이 저장돼요.`; }
  else {
    $('next').innerHTML = ''; if (f.next) { $('next').append(`다음 ${f.next.name} `); const s = document.createElement('span'); s.textContent = `${kmt(f.next.d)} · ${hmt(f.next.min)}${f.next.up > 20 ? ` · 오르막 ${Math.round(f.next.up / 10) * 10}m` : ''}`; $('next').append(s); }
    const w = em > ss - 30, a = w ? `<span class="w">일몰 ${mclock(ss)}, 도착이 ${em > ss ? '더 늦어요' : '빠듯해요'}</span>` : `일몰 ${mclock(ss)}`;
    const st = f.steep ? (f.steep.d < 5 ? '급경사 구간' : `${kmt(f.steep.d)} 앞 급경사`) : '';
    $('note').innerHTML = [a, st, f.paced ? '내 속도 반영' : ret ? '지금까지의 속도 기준' : trk.base !== 1 ? '지난 산행 속도 기준' : '평균 속도 기준', route.c.off ? '코스 선은 추정' : ''].filter(Boolean).join(' · ');
  }
  { /* 하산 경고 */
    const nd = new Date(now()), nm = nd.getHours() * 60 + nd.getMinutes(), was = dusk; dusk = trk.done ? 0 : duskLevel(nm, em, ss, dusk);
    if (dusk > was && dusk > duskSeen) beep(2); if (dusk < duskSeen) duskSeen = dusk;
    const box = $('dusk'); box.hidden = dusk <= duskSeen || trk.off;
    if (!box.hidden) {
      const bk = ret && ret.dest ? homeMin() : trk.back(), be = new Date(now() + bk * 60e3);
      $('dt').textContent = ['', '해 지기 전까지 여유가 적어요', '해 지기 전에 못 내려올 것 같아요', '해가 졌어요'][dusk];
      $('ds').textContent = `${dusk === 3 ? '랜턴을 켜고 천천히 걸으세요. ' : ''}도착 예상 ${clock(eta)}, 일몰 ${mclock(ss)}.${(!ret || ret.dest) && bk + 10 < f.min ? ` 지금 되돌아가면 출발점에 ${clock(be)}쯤 도착해요.` : ''}`; }
  }
  const sw = $('bswap'), al = trk.alts[0]; sw.hidden = !al || trk.off || trk.done;
  if (al) { const toDown = al.s > trk.p; sw.textContent = /^(out|ob)$/.test(route.c.mode) ? (toDown ? '내려가는 길이에요' : '아직 올라가요') : (toDown ? '돌아오는 길이에요' : '아직 가는 길이에요'); }
  { /* 갈림길 안내 */
    const T = f.turn, on = T && T.d < 300 && !trk.off && !trk.done && !trk.wrong, box = $('turn'); box.hidden = !on && !trk.wrong;
    if (trk.wrong && !trk.off && trk.near) { box.hidden = false; box.style.background = '#b3210f'; box.className = ''; const nx = route.at(route.x, trk.near.s), ny = route.at(route.y, trk.near.s), br = (Math.atan2(nx - me.x, -(ny - me.y)) * 180 / Math.PI + 360) % 360; $('ta').innerHTML = '<path d="M24 8v20M24 39v.5"/>'; $('tt').textContent = '다른 길로 들어선 것 같아요'; $('ts').textContent = `코스는 ${DIR[Math.round(br / 45) % 8]}쪽 ${Math.round(trk.d)}m 옆이에요. 갈림길로 되돌아가세요.`; }
    else if (trk.off) box.hidden = true;
    else if (on) { box.style.background = ''; box.className = T.key ? '' : 'soft'; $('ta').innerHTML = turnIcon(T.turn);
      $('tt').textContent = `${T.d < 20 ? '여기서' : kmt(T.d) + ' 앞 갈림길'} ${T.text}`; $('ts').textContent = [[f.next && f.next.d > T.d ? `${f.next.name} 쪽` : '', T.slope].filter(Boolean).join(', '), T.not].filter(Boolean).join(' · '); }
  }
  const bn = $('banner'); bn.hidden = !trk.off;
  if (trk.off && me) { const tx = route.at(route.x, trk.near.s), ty = route.at(route.y, trk.near.s), br = (Math.atan2(tx - me.x, -(ty - me.y)) * 180 / Math.PI + 360) % 360;
    $('btxt').textContent = `${ret ? ret.dest ? '바꾼 길' : '돌아가는 길' : '코스'}에서 ${kmt(trk.d)} 벗어났어요`; $('bsub').textContent = `${DIR[Math.round(br / 45) % 8]}쪽이 가장 가까운 ${ret ? '길' : '코스'}예요.${route.c.off ? ' 코스 선이 추정이라 틀릴 수 있어요. 현장 표지판을 먼저 따르세요.' : ''}`; $('barrow').style.transform = `rotate(${br - (head != null ? head : 0)}deg)`; }
}
function profile() {
  const e = $('prof'), r = e.getBoundingClientRect(); if (!route || !r.width) return; const w = r.width, h = r.height, q = Math.min(3, devicePixelRatio || 1), c = e.getContext('2d');
  if (e.width !== Math.round(w * q)) { e.width = Math.round(w * q); } if (e.height !== Math.round(h * q)) e.height = Math.round(h * q);
  c.setTransform(q, 0, 0, q, 0, 0); c.clearRect(0, 0, w, h);
  const lo = Math.min(...route.es), hi = Math.max(...route.es), top = 17, px = s => 7 + s / route.L * (w - 14), py = v => h - 3 - (v - lo) / Math.max(60, hi - lo) * (h - top - 5);
  const area = (a, b, col) => { c.beginPath(); c.moveTo(px(a), h); for (let i = 0; i <= 160; i++) { const s = a + (b - a) * i / 160; c.lineTo(px(s), py(route.at(route.es, s))); } c.lineTo(px(b), h); c.fillStyle = col; c.fill(); };
  area(0, route.L, '#cbd6c0'); const p = trk && trk.joined ? trk.p : null; if (p > 0) area(0, p, '#8fa593');
  for (const d of route.grade) { c.beginPath(); for (let i = d[0]; i <= d[1]; i++) c.lineTo(px(route.s[i]), py(route.es[i])); c.strokeStyle = LV[d[2]]; c.lineWidth = 3; c.stroke(); }
  c.font = '600 11px -apple-system,"Apple SD Gothic Neo","Noto Sans KR",sans-serif'; const im = route.es.indexOf(hi), pk = route.pts.find(v => v.k === 'k' && Math.abs(v.i - im) < 12)?.name, kn = pk && D.lab.find(l => l[4] === 'p' && (l[0] === pk || l[0] === `북한산(${pk})`)), tx = `${pk || '최고'} ${kn ? kn[3] : Math.round(Math.max(...route.ele))}m`, tw = c.measureText(tx).width;
  c.fillStyle = '#1d2b26'; c.textAlign = 'left'; c.fillText(tx, Math.max(4, Math.min(w - tw - 4, px(route.s[im]) - tw / 2)), 11);
  if (p != null) { c.beginPath(); c.arc(px(p), py(route.at(route.es, p)), 6, 0, 7); c.fillStyle = '#1769e0'; c.fill(); c.lineWidth = 2.5; c.strokeStyle = '#fff'; c.stroke(); }
}

/* ── 산행 기록 ── */
const logs = () => LS.get('logs') || [];
/* 지나온 길 한 점: [x, y, 끊김, 마지막으로 머문 때, 도착한 때] */
/* 사람이 낼 수 없는 속도로 튄 GPS 값은 세 번 이어질 때만 믿는다 */
function spike(x, y, t, l) { if (!l || t - l[3] > 120e3 || Math.hypot(x - l[0], y - l[1]) / Math.max(1, (t - l[3]) / 1e3) < 8 || sim) { spike.n = 0; return false; } return (spike.n = (spike.n || 0) + 1) < 3; }
function addPoint(x, y, t, l) {
  const gap = !l || t - l[3] > 120e3, p = trk.joined && !trk.off && !trk.offN ? trk.p : null, h = elev(x, y); track.push([x, y, gap, t, t]);
  if (!l) { stat.t0 = t; stat.ref = h; }
  else {
    const d = Math.hypot(x - l[0], y - l[1]), q = stat.p, on = gap && p != null && q != null && p > q;
    if (gap) stat.gap += t - l[3];
    stat.dist += on ? Math.max(d, p - q) : d;
    if (on && p - q > d) { stat.up += route.at(route.up, p) - route.at(route.up, q); stat.ref = h; }
    else if (h - stat.ref > 5) { stat.up += h - stat.ref; stat.ref = h; } else if (h < stat.ref) stat.ref = h;
  }
  stat.p = p; stat.t1 = t;
}
/* 이번 산행의 예상 시간과 걸린 시간 합(돌아가는 길로 바꾼 경우 앞부분 포함) */
const part = t => t.joined ? [t.plan, ((t.done && t.tDone || t.tm) - t.t0) / 60e3] : [0, 0];
function effort() { const a = [stat.ex, part(trk), ret ? part(orig.trk) : [0, 0]], r = v => Math.round(v * 10) / 10; return { plan: r(a[0][0] + a[1][0] + a[2][0]), act: r(a[0][1] + a[1][1] + a[2][1]) }; }
function storeHike() {
  if (!stat || !stat.t0 || (stat.dist < 100 && !trk.joined)) return null;
  const t1 = trk.done ? trk.tDone || trk.tm : Math.max(stat.t1, track[track.length - 1][3]); let px = 0, py = 0, pt = Math.round(stat.t0 / 1e3);
  const pts = track.map(q => { const x = Math.round(q[0]), y = Math.round(q[1]), t = Math.round(q[4] / 1e3), r = [x - px, y - py, t - pt]; if (q[2]) r.push(1); px = x; py = y; pt = t; return r.join(); }).join(';');
  const g = { k: Date.now(), id: hc.id, rev: hc.rev, name: hc.name, ret: !!ret, t0: stat.t0, t1, dist: Math.round(stat.dist), up: Math.round(stat.up), gap: Math.round(stat.gap / 60e3), ...effort(), done: trk.done, sim: !!sim, pts };
  const all = logs().filter(q => !(g.sim && q.sim)); all.push(g);
  if (!LS.set('logs', all)) { toast('저장 공간이 부족해서 기록을 저장하지 못했어요. 지난 기록을 GPX로 내보낸 뒤 지워 주세요.'); return false; }
  return g;
}
const unpack = g => { let x = 0, y = 0, t = Math.round(g.t0 / 1e3); return g.pts ? g.pts.split(';').map(s => { const a = s.split(',').map(Number); x += a[0]; y += a[1]; t += a[2]; return [x, y, !!a[3], t * 1e3, t * 1e3]; }) : []; };
const day = ms => { const d = new Date(ms); return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일`; };
function gpx(g) {
  const e = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]); let o = '', open = false;
  for (const q of unpack(g)) { if (q[2] || !open) { o += (open ? '</trkseg>' : '') + '<trkseg>'; open = true; } o += `<trkpt lat="${(D.N - q[1] / KY).toFixed(6)}" lon="${(D.W + q[0] / KX).toFixed(6)}"><ele>${elev(q[0], q[1]).toFixed(0)}</ele><time>${new Date(q[4]).toISOString().slice(0, 19)}Z</time></trkpt>`; }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Bukhansan Gil" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>${e(day(g.t0) + ' ' + g.name)}</name>${o}${open ? '</trkseg>' : ''}</trk></gpx>\n`;
}
async function exportGpx(g) {
  if ($('inline-data')) return toast('미리보기에서는 파일을 내보낼 수 없어요. 앱을 올린 뒤에 돼요.');
  const d = new Date(g.t0), nm = `bukhansan-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.gpx`, f = new File([gpx(g)], nm, { type: 'application/gpx+xml' });
  if (navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = nm; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60e3);
}
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
const cells = (box, a, c) => { const d = el('div', c); for (const [k, v] of a) { const q = el('div'); q.append(el('small', '', k)); const b = el('b'); b.innerHTML = v; q.append(b); d.append(q); } box.append(d); };
function logList() {
  const b = $('lb'), all = logs().reverse(), real = all.filter(g => !g.sim); $('lt').textContent = '산행 기록'; b.textContent = '';
  if (!all.length) b.append(el('p', '', '아직 기록이 없어요. 산행을 끝내면 걸은 길, 시간, 거리, 오르막이 여기에 모여요.'));
  else if (real.length) cells(b, [['산행', `${real.length}<i>번</i>`], ['걸은 거리', km(real.reduce((s, g) => s + g.dist, 0))], ['오르막', `${real.reduce((s, g) => s + g.up, 0).toLocaleString()}<i>m</i>`]], 'sum');
  const pb = pastPace(all.slice().reverse()); if (pb !== 1) b.append(el('p', '', `예상 시간에 최근 산행 속도를 반영해요. 지금은 기본 계산의 ${Math.round(pb * 100)}%예요.`));
  for (const g of all) { const q = el('button', 'c'); q.append(el('b', '', g.name), el('span', '', `${g.sim ? '시험 걷기 · ' : ''}${day(g.t0)} · ${kmt(g.dist)} · ${hmt((g.t1 - g.t0) / 60e3)}${g.done || g.sim ? '' : ' · 중간에 끝냄'}`)); q.onclick = () => logOne(g); b.append(q); }
  $('shl').hidden = false;
}
function logOne(g) {
  const b = $('lb'); $('lt').textContent = day(g.t0); b.textContent = ''; b.append(el('p', '', (g.sim ? '시험 걷기: ' : '') + g.name + (g.rev ? ' · 반대로' : '')));
  cells(b, [['걸은 거리', km(g.dist)], ['걸린 시간', hm((g.t1 - g.t0) / 60e3)], ['오르막', `${g.up}<i>m</i>`], ['시작과 끝', `${clock(new Date(g.t0))}~${clock(new Date(g.t1))}`]], 'sum g2');
  if (g.gap > 1) b.append(el('p', '', `화면이 꺼져 있던 ${hmt(g.gap)} 동안은 길이 기록되지 않아서, 코스에 있었으면 코스 길이로 거리를 채웠어요.`));
  const r = el('div', 'row'), r2 = el('div', 'row'), bt = (t, c, f, w) => { const q = el('button', 'btn' + c, t); q.onclick = f; w.append(q); };
  bt('지도에서 보기', ' go', () => { setCourse(g.id, g.rev); track = unpack(g); viewing = true; $('shl').hidden = true; toast('파란 선이 걸은 길이에요'); draw(); }, r); bt('GPX 내보내기', '', () => exportGpx(g), r);
  bt('목록으로', '', logList, r2); bt('기록 지우기', '', () => ask('이 기록을 지울까요?', '지우면 되돌릴 수 없어요.', '지우기', () => { LS.set('logs', logs().filter(q => q.k !== g.k)); logList(); ui(); }, true), r2); b.append(r, r2);
}

/* ── 출발점으로 돌아가기 ── */
let NET = null; const getNet = () => NET ||= new Net(D.net, elev, D.K);
const places = () => { const o = D.lab.map(l => [/^[A-Z]/.test(l[0]) ? '문필봉' : l[0], X(l[2]), Y(l[1]), 'k']), seen = new Set(o.map(q => q[0])); for (const c of D.courses) for (const p of c.pts) if (p[0] > 0 && p[0] < c.lat.length - 1 && !seen.has(p[1])) { seen.add(p[1]); o.push([p[1], X(c.lon[p[0]]), Y(c.lat[p[0]]), p[2]]); } return o; };
function backWays() {
  const N = getNet(), s = track[0], pl = places(), out = [], or = orig ? orig.route : route, home = Math.hypot(or.x[0] - s[0], or.y[0] - s[1]) < 150 ? or.pts[0].name : '출발한 곳';
  const mk = pts => { const c = N.course(pts, D, pl, home), r = new Route(c, D, false, D.K); return { c, r, bad: r.unknown.reduce((a, u) => a + r.s[u[1]] - r.s[u[0]], 0), gap: r.unsure.reduce((a, u) => a + r.s[u[1]] - r.s[u[0]], 0) }; };
  const a = mk(N.retrace(track, me.x, me.y)); a.kind = '온 길 되짚기'; a.best = true; out.push(a);
  const f = N.find([me.x, me.y], [s[0], s[1]]);
  if (f) { const b = mk(f), near = b.r.x.filter((x, i) => { for (let j = 0; j < a.r.n; j++) if (Math.hypot(a.r.x[j] - x, a.r.y[j] - b.r.y[i]) < 30) return true; return false; }).length / b.r.n; b.kind = '다른 등산로로'; if (near > 0.92) a.same = true; else out.push(b); } else a.none = true;
  return out;
}
/* 산행 중에 고를 수 있는 봉우리와 문. 암릉이거나 출입이 막힌 봉우리는 뺀다 */
const NOGO = /만경대|염초봉|인수봉|노적봉|보현봉|장군봉|사자봉/;
let DEST = null;
function dests() {
  if (DEST) return DEST; const N = getNet(), o = new Map();
  const add = (n, x, y) => { n = n.replace(/^북한산\(|\)$/g, ''); if (o.has(n) || NOGO.test(n)) return; const s = N.snap(x, y, 30); if (s && (N.ok[s.e] || N.f[s.e] > 0)) o.set(n, { n, x: s.x, y: s.y }); };
  for (const l of D.lab) if (l[4] === 'p' && !/^[A-Z]/.test(l[0])) add(l[0], X(l[2]), Y(l[1]));
  for (const c of D.courses) for (const p of c.pts) if (p[2] === 'k' || /(문|바위|고개|하루재)$/.test(p[1]) && !/철망/.test(p[1])) add(p[1], X(c.lon[p[0]]), Y(c.lat[p[0]]));
  return DEST = [...o.values()];
}
const homeName = () => { const or = orig ? orig.route : route, s = track[0]; return Math.hypot(or.x[0] - s[0], or.y[0] - s[1]) < 150 ? or.pts[0].name : '출발한 곳'; };
/* 지금 위치 → 봉우리 → 출발점 */
function viaWay(d, pl, home) {
  const N = getNet(), a = N.find([me.x, me.y], [d.x, d.y]), b = a && N.find([d.x, d.y], [track[0][0], track[0][1]]); if (!b) return null;
  const c = N.course([...a, ...b], D, [[d.n, d.x, d.y, 'k'], ...pl.filter(p => p[0] !== d.n)], home); c.name = `${d.n} 들렀다 돌아가기`; c.dest = d.n; c.mode = 'ob'; c.pts[0][1] = '길 바꾼 곳';
  const r = new Route(c, D, false, D.K); let L = 0; for (let i = 1; i < a.length; i++) L += Math.hypot(a[i][0] - a[i - 1][0], a[i][1] - a[i - 1][1]);
  const s = Math.min(r.L, L); c.summit = r.seg(s); return { c, r, s, bad: r.unknown.reduce((q, u) => q + r.s[u[1]] - r.s[u[0]], 0) };
}
const isLate = m => now() + m * 60e3 > new Date(now()).setHours(0, 0, 0, 0) + sunset(new Date(now())) * 60e3;
function destList() {
  const b = $('blist'), bp = basePace(), pl = places(), home = homeName(); $('bt').textContent = '어느 봉우리로 갈까요?'; b.textContent = ''; b.append(el('p', '', '가까운 순서예요. 시간은 들렀다가 출발점까지 돌아오는 것까지예요.'));
  const all = dests().map(d => ({ ...d, d: Math.hypot(d.x - me.x, d.y - me.y) })).filter(d => d.d > 80).sort((p, q) => p.d - q.d), top = all.find(d => d.n === '백운대'); let list = all.slice(0, 14); if (top && !list.includes(top)) list.push(top);
  const box = el('div'); b.append(box); const more = el('button', 'btn', '더 먼 곳 보기'); more.style.width = '100%'; more.onclick = () => { more.remove(); fill(all.filter(d => !list.includes(d)).slice(0, 20)); }; b.append(more);
  const fill = arr => { let i = 0; const step = () => { if (i >= arr.length || !box.isConnected) return; const d = arr[i++], w = viaWay(d, pl, home); if (w) { const q = el('button', 'opt'), m = w.r.T * bp; q.append(el('b', '', d.n), el('span', '', `${kmt(w.s)} 앞 · ${hmt(w.r.at(w.r.t, w.s) * bp)} 뒤 도착`), el('span', '', `출발점까지 모두 ${kmt(w.r.L)} · ${hmt(m)}`)); if (isLate(m)) q.append(el('em', '', '해 지기 전에 못 돌아와요')); q.onclick = () => destOne(d, w); box.append(q); } setTimeout(step, 0); }; step(); };
  fill(list); $('shb').firstElementChild.scrollTop = 0;
}
function destOne(d, w) {
  const b = $('blist'), bp = basePace(), T = w.r.T * bp, g = w.r.at(w.r.t, w.s) * bp, up = w.r.at(w.r.up, w.s), ss = sunset(new Date(now())), at = m => clock(new Date(now() + m * 60e3)); $('bt').textContent = `${d.n}로 바꾸기`.replace(/([가-힣])로 바꾸기/, (m, ch) => { const j = (ch.charCodeAt(0) - 0xAC00) % 28; return ch + (j && j !== 8 ? '으로' : '로') + ' 바꾸기'; }); b.textContent = '';
  cells(b, [[`${d.n} 도착`, at(g)], ['출발점 도착', at(T)], [`${d.n}까지`, `${km(w.s)}`], ['모두 합쳐', `${km(w.r.L)}`], ['걸리는 시간', hm(T)], ['앞으로 오르막', `${Math.round(w.r.up[w.r.n - 1] / 10) * 10}<i>m</i>`]], 'sum g2');
  const left = ss - (() => { const e = new Date(now()); return e.getHours() * 60 + e.getMinutes(); })() - T;
  b.append(left < 0 ? el('p', 'w', `일몰 ${mclock(ss)}보다 ${hmt(-left)} 늦게 돌아와요. 이 길은 권하지 않아요.`) : left < 60 ? el('p', 'w', `일몰 ${mclock(ss)}까지 여유가 ${hmt(left)}뿐이에요.`) : el('p', '', `일몰 ${mclock(ss)}까지 여유가 ${hmt(left)} 있어요.`));
  if (left >= 0 && left < 60) b.lastChild.append(' 쉬는 시간까지 생각하면 빠듯해요.');
  const v = w.r.pts.slice(1, -1).map(p => p.name); if (v.length) b.append(el('p', '', `지나는 곳: ${v.join(' → ')}`));
  if (w.bad > 30) b.append(el('p', 'w', `이 앱의 코스에 없는 산길이 ${kmt(w.bad)} 있어요. 상태와 통제 여부를 몰라요.`));
  const r = el('div', 'row'), x = el('button', 'btn go', '이 길로 가기'), y = el('button', 'btn', '다른 곳'); x.onclick = () => startBack(w.c); y.onclick = destList; r.append(x, y); b.append(r); $('shb').firstElementChild.scrollTop = 0;
}
const basePace = () => Math.max(0.6, Math.min(2, trk.pace() * (ret ? 1 : route.ratio)));
/* 지금 바로 출발점으로 가면 걸리는 시간(분), 1분마다 다시 계산 */
function homeMin() { const t = now(); if (homeMin.t == null || Math.abs(t - homeMin.t) > 60e3) { const N = getNet(), f = N.find([me.x, me.y], [track[0][0], track[0][1]]); homeMin.t = t; homeMin.v = f ? new Route(N.course(f, D, [], ''), D, false, D.K).T : 1e6; } return homeMin.v * trk.pace(); }
function openBack() {
  if (!me || !track.length) return toast('아직 내 위치를 찾는 중이에요'); const b = $('blist'), bp = basePace(), ss = sunset(new Date(now())); $('bt').textContent = '길 바꾸기'; b.textContent = ''; b.append(el('h3', '', '출발점으로 돌아가기'));
  const ways = backWays();
  for (const w of ways) { const q = el('button', 'opt'), h = el('b', '', w.kind), m = w.r.T * bp, e = new Date(now() + m * 60e3), late = now() + m * 60e3 > new Date(now()).setHours(0, 0, 0, 0) + ss * 60e3; if (w.best) h.append(el('i', '', '추천'));
    q.append(h, el('span', '', `${kmt(w.r.L)} · ${hmt(m)} · ${clock(e)} 도착 · 오르막 ${Math.round(w.r.up[w.r.n - 1] / 10) * 10}m`));
    if (w.best) q.append(el('span', '', w.same ? '이미 걸어 본 길이고, 가장 가까운 길이기도 해요.' : '이미 걸어 본 길이라 가장 안전해요.')); else { const v = w.r.pts.slice(1, -1).filter(p => p.name).slice(0, 4).map(p => p.name); if (v.length) q.append(el('span', '', `${v.join(', ')} 지나가요`)); }
    if (w.bad > 30) q.append(el('em', '', `이 앱의 코스에 없는 산길이 ${kmt(w.bad)} 있어요. 상태와 통제 여부를 몰라요.`));
    if (w.gap > 60) q.append(el('em', '', `화면이 꺼져 있어 길을 모르는 구간이 ${kmt(w.gap)} 있어요.`));
    if (late) q.append(el('em', '', `일몰 ${mclock(ss)}보다 늦어요.`));
    q.onclick = () => startBack(w.c); b.append(q); }
  if (ways[0].none) b.append(el('p', '', '150m 안에 이어지는 등산로를 찾지 못해서 온 길만 보여줘요.'));
  b.append(el('h3', '', '계속 걷기')); { const q = el('button', 'opt'); q.append(el('b', '', '다른 봉우리로 가기'), el('span', '', '백운대처럼 새 목적지를 고르면 거기 들렀다가 출발점으로 돌아오는 길을 안내해요.')); q.onclick = destList; b.append(q); }
  if (ret) { const q = el('button', 'opt'); q.append(el('b', '', '원래 코스로 계속 걷기'), el('span', '', orig.route.c.name)); q.onclick = resumeCourse; b.append(q); }
  $('shb').hidden = false;
}
const guide = () => { trk.net = getNet(); route.turns ||= trk.net.junctions(route); };
function applyRoute(r, t) { route = r; trk = t; guide(); stat.p = null; $('cname').textContent = ret ? ret.name : route.c.name + (route.rev ? ' · 반대로' : ''); }
function startBack(c) {
  const bp = basePace(); if (ret) { const e = part(trk); stat.ex = [stat.ex[0] + e[0], stat.ex[1] + e[1]]; } else orig = { route, trk };
  ret = c; { const r = new Route(c, D, false, D.K); applyRoute(r, new Tracker(r, { base: bp })); } duskSeen = 0; dusk = 0;
  trk.fix(me.x, me.y, me.acc, now()); $('shb').hidden = true; toast('보라색 테두리 길을 따라가세요'); save(); ui(); profile(); draw();
}
function resumeCourse() {
  const e = part(trk); stat.ex = [stat.ex[0] + e[0], stat.ex[1] + e[1]]; const o = orig.trk, away = now() - o.tm; ret = null; const r = orig.route; orig = null;
  if (o.t0) o.t0 += away; o.tm = now() - 60e3; o.off = false; o.offN = 0; o.jump = null; o.rev0 = null; o.hist = []; applyRoute(r, o);
  trk.fix(me.x, me.y, me.acc, now()); $('shb').hidden = true; toast('원래 코스로 안내해요'); save(); ui(); profile(); draw();
}
$('bret').onclick = openBack; $('bret2').onclick = openBack;

/* ── 내 위치 보내기 ── */
function message() {
  const n = pointNo(me.lat, me.lon), old = now() - me.at > 120e3, L = [];
  if (sim) L.push('[시험 걷기의 가상 위치예요]');
  L.push(going ? (ret ? ret.dest ? `북한산 등산 중이에요. ${ret.dest}에 들렀다가 출발점으로 돌아가요.` : '북한산에서 출발점으로 돌아가는 중이에요.' : `북한산 등산 중이에요. (${route.c.name})`) : '지금 북한산 앱에서 보내는 내 위치예요.');
  L.push(`${old ? '마지막 위치' : '위치'} (${clock(new Date(me.at))}, 오차 약 ${Math.round(me.acc)}m)`, `https://map.kakao.com/link/map/${encodeURIComponent('내위치')},${me.lat.toFixed(6)},${me.lon.toFixed(6)}`);
  if (n) L.push(`국가지점번호 ${n.t}`);
  if (going && trk.joined && !trk.done) { const f = trk.info(); L.push(`남은 거리 ${kmt(f.left)}, 도착 예상 ${clock(new Date(now() + f.min * 60e3))}`); }
  return L.join('\n');
}
$('bsend').onclick = () => { if (!me) return toast('아직 내 위치를 찾는 중이에요'); const pv = !!$('inline-data') || !navigator.share; $('msg').textContent = message(); $('wshare').hidden = pv; $('wcopy').classList.toggle('go', pv);
  $('wp').textContent = pv ? '아래 글을 복사해서 카톡이나 문자에 붙여 넣으세요.' : '아래 글을 보내요. 받는 사람은 다음 화면에서 골라요.';
  $('wn').textContent = ($('inline-data') ? '올린 앱에서는 카톡이나 문자를 바로 고르는 버튼이 나와요. ' : '') + '보낼 때는 통신이 돼야 해요. 한 번 보낸 위치는 그 뒤로 바뀌지 않아요.'; $('shw').hidden = false; };
$('wshare').onclick = async () => { try { await navigator.share({ text: $('msg').textContent }); $('shw').hidden = true; } catch (e) { if (e.name !== 'AbortError') $('wn').textContent = '보내기 화면을 열지 못했어요. 글을 복사해서 보내 주세요.'; } };
$('wcopy').onclick = async () => { const t = $('msg').textContent; let ok = false; try { await navigator.clipboard.writeText(t); ok = true; } catch { const r = document.createRange(); r.selectNodeContents($('msg')); const s = getSelection(); s.removeAllRanges(); s.addRange(r); try { ok = document.execCommand('copy'); } catch {} } $('wn').textContent = ok ? '복사했어요. 카톡이나 문자에 붙여 넣으세요.' : '복사가 막혀 있어요. 위 글을 길게 눌러 복사해 주세요.'; };
$('blog').onclick = logList; $('dx').onclick = () => { duskSeen = dusk; $('dusk').hidden = true; save(); };

/* ── GPS ── */
/* 위쪽 안내 칸에 가리지 않는 자리에 내 위치를 둔다 */
/* 따라가는 크기: 평소에는 내가 정한 크기, 헷갈리는 갈림길 100m 앞부터 25m 뒤까지는 확대 */
const NEAR = 0.9; let userK = LS.get('uk') || 0.35, hold = null, handAt = -1e9, glide = null;
const junction = () => trk && trk.joined && !trk.off && !trk.done && route.turns ? route.turns.find(q => q.key && trk.p > q.s - 100 && trk.p < q.e + 25) : null;
function followK() {
  if (!going) return V.k < 0.12 ? 0.3 : V.k; const q = junction();
  if (hold && hold.q !== q) hold = null; if (!q) return userK; if (hold) return hold.k; /* 손으로 막 정한 크기는 1분 동안 건드리지 않는다 */
  return Date.now() - handAt < 60e3 ? userK : Math.max(userK, NEAR);
}
/* 따라가는 중에 손으로 바꾼 크기. 자동으로 확대된 동안 바꾼 것은 그 갈림길에서만 쓴다 */
function byHand() { if (!going) return; const q = junction(); if (q && (hold || Date.now() - handAt >= 60e3)) { hold = { q, k: V.k }; return; } userK = V.k; LS.set('uk', userK); handAt = Date.now(); }
/* 위쪽 안내 칸을 뺀, 보이는 지도의 한가운데에 내 위치를 둔다 */
const midY = () => Math.min([...$('top').children].reduce((m, e) => Math.max(m, e.getClientRects().length ? e.offsetTop + e.offsetHeight : 0), 0), vh * 0.6) / 2;
function camera(k, q, a) { V.k = k; spin(q); V.x = me.x - ux(0, a); V.y = me.y - uy(0, a); }
/* soft: 멀리 있다가 돌아올 때처럼 늘 부드럽게 옮긴다 */
function center(soft) {
  if (glide || !me || !vw) return; const a = midY(), k = followK(), q = nav && head != null ? -head * Math.PI / 180 : 0;
  if (!soft && Math.abs(Math.log(k / V.k)) < 0.02 && Math.hypot(sx(me.x, me.y) - vw / 2, sy(me.x, me.y) - vh / 2 - a) < 24 || matchMedia('(prefers-reduced-motion:reduce)').matches || document.visibilityState !== 'visible') { camera(k, q, a); return; }
  /* 줄어들 때 가장자리가 비지 않게 바탕을 먼저 넓게 그려 둔다 */
  const f = { ...V, goal: going ? 0 : k, t: performance.now(), dx: (sx(me.x, me.y) - vw / 2), dy: (sy(me.x, me.y) - vh / 2) }; if (k < V.k * 0.98) { const o = [V.x, V.y, V.k, V.r]; camera(k, q || o[3], a); renderBase(); V.x = o[0]; V.y = o[1]; V.k = o[2]; spin(o[3]); }
  glide = f; moving = 1; requestAnimationFrame(glideStep);
}
function glideStep() {
  const f = glide; if (!f) return; if (!follow || !me || ptr.size) { glide = null; if (!ptr.size) { moving = 0; draw(); } return; }
  const t = Math.min(1, (performance.now() - f.t) / 700), e = t * t * (3 - 2 * t), a = midY(), k = f.goal || followK(), q = nav && head != null ? -head : 0, r0 = f.r * 180 / Math.PI;
  V.k = f.k * (k / f.k) ** e; spin((r0 + wrap(q - r0) * e) * Math.PI / 180); { const dx = f.dx * (1 - e), dy = f.dy + (a - f.dy) * e; V.x = me.x - ux(dx, dy); V.y = me.y - uy(dx, dy); }
  if (t < 1) requestAnimationFrame(glideStep); else { glide = null; moving = 0; } draw();
}
/* 산행 중에 지도를 옮겨 보다가 15초 동안 손을 떼면 다시 나를 따라간다 */
let idle = 0; function comeBack() { clearTimeout(idle); if (!going || follow) return; idle = setTimeout(() => { if (!going || follow || !me || trk.done) return; if (ptr.size || document.querySelector('.sheet:not([hidden])') || document.visibilityState !== 'visible') return comeBack(); follow = true; ui(); center(true); }, 15e3); }
/* 보는 방향. 나침반이 있으면 나침반, 없으면 걸어온 방향. 떨림을 줄이려고 조금씩 따라간다 */
let headT = null, ht = 0, compassAt = 0, crs = null; const wrap = d => ((d + 540) % 360 + 360) % 360 - 180;
function aim(t) { headT = (t + 360) % 360; if (head == null) { head = headT; if (follow && me) center(); draw(); } else if (!ht && Math.abs(wrap(headT - head)) > 2.5) ht = setTimeout(turnStep, 0); }
function turnStep() { ht = 0; if (headT == null || head == null) return; const d = wrap(headT - head); head = (head + (Math.abs(d) < 1 ? d : d * 0.35) + 360) % 360; if (document.visibilityState === 'visible' && me) { if (trk && trk.off && !(turnStep.n = (turnStep.n + 1 || 0) % 3)) ui(); if (follow && nav && !ptr.size) center(); draw(); } if (Math.abs(d) >= 1) ht = setTimeout(turnStep, 66); }
function course(x, y, acc) { if (!crs) { crs = { x, y }; return; } const d = Math.hypot(x - crs.x, y - crs.y); if (d < Math.max(12, Math.min(acc, 40) * 0.8)) return; const a = Math.atan2(x - crs.x, crs.y - y) * 180 / Math.PI; crs = { x, y }; if (Date.now() - compassAt > 5e3) aim(a); }
function setNav(v) { nav = v; LS.set('nav', v); follow = true; if (me) center(true); else if (!v) spin(0); toast(v ? head == null ? '방향을 아직 몰라요. 조금 걸으면 지도가 돌아가요' : '내가 보는 쪽이 위예요' : '북쪽이 위예요'); $('north').setAttribute('aria-label', v ? '북쪽이 위로 오게 보기' : '내가 보는 쪽이 위로 오게 보기'); ui(); draw(); }
function onFix(lat, lon, acc, t) {
  const x = X(lon), y = Y(lat); gerr = ''; me = { x, y, lat, lon, acc, at: t }; if (acc < 60) course(x, y, acc);
  if (going) {
    const l = track[track.length - 1], moved = acc < 40 && (!l || Math.hypot(x - l[0], y - l[1]) > Math.max(8, acc * 0.5)) && !spike(x, y, t, l); if (!moved && l && !spike.n) l[3] = t;
    for (const e of trk.fix(x, y, acc, t)) {
      if (e === 'off') { beep(); } if (e === 'wrong') beep(2); if (e === 'back') toast('코스로 돌아왔어요'); if (e === 'join') toast('코스에 들어섰어요'); if (e === 'flip') toast('겹친 길에서 방향을 바꿨어요'); if (e === 'done') { toast('도착했어요'); beep(1); }
    }
    if (moved) addPoint(x, y, t, l);
    { const T = trk.joined && !trk.off && trk.info().turn; if (T && T.key && T.d < 60 && trk.rung !== T.s) { trk.rung = T.s; beep(1); } }
    if (t - (save.t || 0) > 10e3 || sim) { save.t = t; save(); }
  }
  ui(); if (follow && !ptr.size) center(); profile(); draw();
}
function startWatch() {
  if ($('inline-data')) { if (sim) return; if (going) { stat = null; finish(); } $('shs').hidden = true; ask('미리보기에서는 GPS가 안 돼요', '실제 위치는 앱을 인터넷 주소에 올린 뒤에 볼 수 있어요. 지금은 시험 걷기로 화면이 어떻게 움직이는지 볼 수 있어요.', '시험 걷기', () => { $('shm').hidden = false; }, true); return; }
  if (watch != null || sim) return; if (!navigator.geolocation) { gerr = '이 화면에서는 GPS를 쓸 수 없어요'; ui(); return; }
  watch = navigator.geolocation.watchPosition(p => onFix(p.coords.latitude, p.coords.longitude, p.coords.accuracy, Date.now()), e => {
    if (e.code === 1) { gerr = '위치 권한이 꺼져 있어요'; stopWatch(); ask('위치 권한이 필요해요', '아이폰 설정 > 개인정보 보호 및 보안 > 위치 서비스에서 "Safari 웹사이트"를 "앱을 사용하는 동안"으로 바꾸고 "정확한 위치"를 켜 주세요. 그래도 안 되면 홈 화면 아이콘 대신 사파리에서 이 주소를 열어 보세요.', '확인', () => {}); }
    else if (!me || Date.now() - me.at > 30e3) gerr = 'GPS 신호를 찾는 중'; ui(); }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 30000 });
}
function stopWatch() { if (watch != null) navigator.geolocation.clearWatch(watch); watch = null; }
async function compass() { try { if (window.DeviceOrientationEvent && DeviceOrientationEvent.requestPermission && await DeviceOrientationEvent.requestPermission() !== 'granted') return; } catch { return; }
  if (compass.on) return; compass.on = 1; const DECL = -8.8; /* 아이폰 나침반은 자북 기준. 서울의 자북은 진북보다 약 8.8도 서쪽 */
  addEventListener('deviceorientation', e => { if (e.webkitCompassHeading == null || e.webkitCompassAccuracy < 0) return; compassAt = Date.now(); if (e.webkitCompassAccuracy > 35 && !compass.told) { compass.told = 1; toast('나침반이 흔들려요. 휴대폰을 8자로 몇 번 돌려 주세요'); } aim(e.webkitCompassHeading + DECL + (window.orientation || 0)); }); }
async function setWake(on) { wantWake = on; try { if (on && !wake && document.visibilityState === 'visible') { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } if (!on && wake) { await wake.release(); wake = null; } } catch { wantWake = false; toast('이 기기에서는 화면 켜 두기를 쓸 수 없어요'); }
  $('bwake').classList.toggle('on', wantWake); $('bwake').textContent = wantWake ? '화면 켜 두는 중' : '화면 켜 두기'; }
/* 화면을 다시 켜면 GPS를 새로 잡는다 */
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { if (watch != null) { stopWatch(); startWatch(); } if (wantWake) setWake(true); ui(); draw(); } else save(); });
addEventListener('pagehide', save); setInterval(() => { if (going && !sim) { ui(); draw(); } }, 15e3);

function begin(saved) { viewing = false; going = true; hc = { id: route.c.id, rev: route.rev, name: route.c.name }; ret = orig = null; trk = new Tracker(route, saved ? saved.trk : { base: sim ? 1 : pastPace(logs()) }); track = saved ? saved.track.map(q => [q[0], q[1], !!q[2], (q[4] || 0) * 1e3 || saved.at, (q[3] || 0) * 1e3 || saved.at]) : []; stat = saved && saved.stat || newStat(); dusk = saved && saved.dusk || 0; duskSeen = saved && saved.duskSeen || 0; follow = true; hold = null; handAt = -1e9;
  if (saved && saved.ret) { orig = { route, trk: new Tracker(route, saved.otrk) }; ret = saved.ret; const r = new Route(ret, D, false, D.K), p = stat.p; applyRoute(r, new Tracker(r, saved.trk)); stat.p = p; }
  guide(); $('bend').textContent = '끝내기'; ui(); requestAnimationFrame(resize); }
function finish() { const g = storeHike(); stopWatch(); if (sim) { clearInterval(sim.h); sim = null; me = null; head = headT = null; } crs = null; setWake(false); going = false; trk = null; track = []; if (ret) { ret = null; route = orig.route; orig = null; $('cname').textContent = hc.name + (hc.rev ? ' · 반대로' : ''); } if (g !== false) LS.del('hike'); stat = null; dusk = duskSeen = 0; follow = false; folded = LS.get('fold') !== false; ui(); resize(); fit(); if (g) { toast(g.sim ? '시험 기록을 저장했어요' : '산행 기록을 저장했어요'); logOne(g); $('shl').hidden = false; } }
function simulate(late) {
  if (going) return; const r = route, s0 = { now: new Date().setHours(0, 0, 0, 0) + (late ? sunset(new Date()) - r.T - 45 : 540) * 60e3, m: 0, nx: 0, ny: 0 }; stopWatch(); gerr = ''; sim = s0; head = headT = crs = null; begin();
  const offAt = r.T * 0.3, step = () => {
    s0.now += 6e3; s0.m += late && s0.m > r.T * 0.25 ? 0.06 : 0.1; if (s0.m > r.T) { clearInterval(s0.h); return; }
    let i = 0; while (i < r.n - 2 && r.t[i + 1] < s0.m) i++; const w = Math.min(1, (s0.m - r.t[i]) / Math.max(1e-6, r.t[i + 1] - r.t[i]));
    s0.nx = s0.nx * 0.9 + (Math.random() - 0.5) * 5; s0.ny = s0.ny * 0.9 + (Math.random() - 0.5) * 5;
    const o = Math.max(0, 1 - Math.abs(s0.m - offAt - 4) / 4) * 160, dx = r.x[i + 1] - r.x[i], dy = r.y[i + 1] - r.y[i], l = Math.hypot(dx, dy) || 1;
    const q = offAt && o ? (simulate.n ||= [-dy / l, dx / l]) : (simulate.n = null, [0, 0]);
    const x = r.x[i] + dx * w + s0.nx + q[0] * o, y = r.y[i] + dy * w + s0.ny + q[1] * o;
    onFix(D.N - y / KY, D.W + x / KX, 9, s0.now); };
  s0.step = step; s0.h = setInterval(step, 100); toast(late ? '늦게 출발해서 점점 느려져요' : '가상으로 걸어요');
}
let qf; function ask(t, p, y, f, no) { $('qt').textContent = t; $('qp').textContent = p; $('qy').textContent = y; $('qn').hidden = !no; qf = f; $('shq').hidden = false; $('qy').focus(); }
$('qy').onclick = () => { $('shq').hidden = true; qf && qf(); }; $('qn').onclick = () => { $('shq').hidden = true; };
$('bgo').onclick = () => { try { audio ||= new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); } catch {} compass(); begin(); startWatch(); if (nav && (LS.get('navtip') || 0) < 3) { LS.set('navtip', (LS.get('navtip') || 0) + 1); toast('보는 쪽이 지도 위로 와요. 나침반을 누르면 북쪽이 위예요'); } };
$('brev').onclick = () => setCourse(route.c.id, !route.rev);
const pickSim = () => { $('shm').hidden = false; }; $('bsim').onclick = pickSim; for (const [b, l] of [['m1', false], ['m2', true]]) $(b).onclick = () => { $('shm').hidden = true; simulate(l); }; $('bend').onclick = () => trk && (trk.done || sim) ? finish() : ask('산행을 끝낼까요?', '걸은 길과 시간은 산행 기록에 저장돼요.', '끝내기', finish, true);
$('bwake').onclick = () => setWake(!wantWake); $('bswap').onclick = () => { trk.swap(); ui(); profile(); draw(); save(); };
$('bfit').onclick = fit; $('north').onclick = () => setNav(!(nav && V.r)); $('bme').onclick = () => { follow = true; if (!going) { compass(); startWatch(); } if (me) { if (!going) V.k = Math.max(V.k, 0.3); center(true); if (me.x < 0 || me.y < 0 || me.x > MW || me.y > MH) toast('지금 위치는 이 지도 밖이에요'); } ui(); draw(); };
$('bcmp').onclick = e => { if (!navigator.onLine) { e.preventDefault(); $('bcmp').lastChild.textContent = '지금은 인터넷이 없어서 열 수 없어요'; } };
$('fold').onclick = () => toggleFold(!folded); $('bgo2').onclick = () => $('bgo').click();
{ let y0 = null; const p = $('panel'); p.addEventListener('touchstart', e => { y0 = e.touches[0].clientY; }, { passive: true }); p.addEventListener('touchend', e => { if (y0 == null) return; const d = e.changedTouches[0].clientY - y0; y0 = null; if (Math.abs(d) > 40) toggleFold(d > 0); }, { passive: true }); }
$('pick').onclick = () => { if (going) return toast('산행을 끝내면 코스를 바꿀 수 있어요'); $('bcmp').lastChild.textContent = '인터넷이 있어야 열려요'; $('shc').hidden = false; };
for (const s of document.querySelectorAll('.sheet')) if (s.id !== 'shq') s.addEventListener('click', e => { if (e.target === s || e.target.hasAttribute('data-x')) s.hidden = true; });
$('bsos').onclick = () => {
  const b = $('sosb'), p = me && pointNo(me.lat, me.lon), kv = (k, v) => { const d = document.createElement('div'); d.className = 'kv'; d.innerHTML = '<small></small><b></b>'; d.children[0].textContent = k; d.children[1].textContent = v; b.append(d); }; b.textContent = '';
  if (me) { const m = Math.round((now() - me.at) / 60e3); if (p) kv(`국가지점번호 (이 번호를 119에 말하세요)`, p.t); kv('위도, 경도', `${me.lat.toFixed(5)}, ${me.lon.toFixed(5)}`); kv('GPS 오차와 확인 시각', `약 ${Math.round(me.acc)}m, ${m < 1 ? '방금' : m + '분 전'}`); if (sim) kv('주의', '시험 걷기의 가상 위치예요'); }
  else { const d = document.createElement('p'); d.textContent = '아직 내 위치를 몰라요. 위치 권한을 허용하면 신고할 때 말할 위치 번호가 여기에 나와요. 가까운 표지판의 국가지점번호나 다목적위치표지판 번호를 말해도 돼요.'; b.append(d); startWatch(); }
  $('shs').hidden = false; };
for (const p of D.phones) { const a = document.createElement('a'); a.className = 'call s'; a.href = 'tel:' + p.t; a.textContent = `${p.n} ${p.t}`; $('phones').append(a); }
/* 코스 목록 */
{ const by = {}; for (const c of D.courses) (by[c.area] ||= []).push(c);
  $('bcmp').href = D.cmp;
  for (const [a, l] of Object.entries(by)) { const h = document.createElement('h3'); h.textContent = a; $('clist').append(h);
    for (const c of l) { const r = new Route(c, D, false, D.K), b = document.createElement('button'); b.className = 'c'; b.innerHTML = '<b></b><span></span>'; b.children[0].textContent = c.off ? `${c.name}: ${c.off.txt.replace(/~/g, ' → ')}` : c.name; b.children[1].textContent = `${kmt(r.L)} · ${hmt(r.T)} · 오르막 ${Math.round(r.up[r.n - 1] / 10) * 10}m${c.off ? ` · 공단 발표 편도 ${c.off.km}km ${hmt(c.off.min)} · 코스 선은 추정${c.off.note ? ` · ${c.off.note}` : ''}` : c.u.length ? ' · 일부 구간 위치 부정확' : ''}`; b.onclick = () => { setCourse(c.id, false); $('shc').hidden = true; }; $('clist').append(b); } } }

const h0 = location.hash.slice(1), hk = LS.get('hike'), lc = LS.get('course') || { id: 'b01', rev: false };
if (hk && hk.trk && Date.now() - hk.at < 18 * 36e5) { setCourse(hk.id, hk.rev); begin(hk); ask('산행을 이어서 할까요?', '저장된 산행 기록이 있어요.', '이어서 하기', () => { try { audio ||= new (window.AudioContext || window.webkitAudioContext)(); } catch {} compass(); startWatch(); }, false); }
else setCourse(lc.id, lc.rev);
/* 비교 페이지에서 온 링크: 주소 끝의 #코스번호로 그 코스를 연다 */
function openHash(first) {
  const id = first || location.hash.slice(1); if (!id || !D.courses.some(c => c.id === id) || id === route.c.id) return;
  if (going) toast('산행 중이라 코스를 바꾸지 않았어요. 끝낸 뒤에 골라 주세요.'); else { setCourse(id, false); for (const e of document.querySelectorAll('.sheet')) e.hidden = true; }
}
if (h0) openHash(h0); addEventListener('hashchange', () => openHash());
new ResizeObserver(resize).observe($('mapbox')); resize();

/* ── 인터넷 없이 열기 ── */
if ('serviceWorker' in navigator && !$('inline-data')) {
  if (navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', () => { if (!going && !document.querySelector('.sheet:not([hidden])')) location.reload(); });
  const ready = () => { saved0 = true; ui(); $('offst').textContent = '지도가 이 기기에 저장됐어요. 인터넷 없이도 열려요.'; if (!LS.get('offok')) { LS.set('offok', 1); toast('지도 저장 완료. 이제 인터넷 없이도 열려요.'); } };
  $('offst').textContent = '지도를 저장하는 중이에요.';
  navigator.serviceWorker.register('sw.js').catch(() => { $('offst').textContent = '지도 저장에 실패했어요. 인터넷에 연결하고 다시 열어 주세요.'; });
  navigator.serviceWorker.ready.then(ready); navigator.storage?.persist?.().catch(() => {});
}
window.__app = { get trk() { return trk; }, get sim() { return sim; }, get route() { return route; }, get stat() { return stat; }, get dusk() { return dusk; }, get ret() { return ret; }, get track() { return track; }, get me() { return me; }, get follow() { return follow; }, junction, D, openBack, logs, gpx, message, onFix, finish, V, draw };
})();

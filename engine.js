'use strict';
/* 위치 계산 엔진: 화면과 무관한 순수 함수라 node에서도 시험할 수 있음 */
const Engine = (() => {
  const KX = 111320 * Math.cos(37.645 * Math.PI / 180), KY = 110990;
  const tobler = g => 6 * Math.exp(-3.5 * Math.abs(g + 0.05)); // km/h

  class Route {
    constructor(c, geo, rev, K) {
      const f = a => rev ? a.slice().reverse() : a.slice(), n = c.lat.length, last = n - 1;
      this.c = c; this.rev = rev; this.n = n;
      this.lat = f(c.lat); this.lon = f(c.lon); this.ele = f(c.ele);
      this.x = this.lon.map(v => (v - geo.W) * KX); this.y = this.lat.map(v => (geo.N - v) * KY);
      this.s = [0];
      for (let i = 1; i < n; i++) this.s.push(this.s[i - 1] + Math.hypot(this.x[i] - this.x[i - 1], this.y[i] - this.y[i - 1]));
      this.L = this.s[last];
      this.es = this.ele.map((_, i) => { let a = 0, k = 0; for (let j = Math.max(0, i - 2); j <= Math.min(last, i + 2); j++) { a += this.ele[j]; k++; } return a / k; });
      if (!rev) this.t = c.t.slice();
      else { this.t = [0]; for (let i = 1; i < n; i++) { const d = this.s[i] - this.s[i - 1]; this.t.push(this.t[i - 1] + d / 1000 / tobler((this.es[i] - this.es[i - 1]) / Math.max(d, 1)) * 60 * K); }
        /* 자료의 예상 시간이 계산값과 다르면(공단 발표 시간 등) 같은 비율로 맞춘다 */
        let fw = 0; for (let i = last; i > 0; i--) { const d = this.s[i] - this.s[i - 1]; fw += d / 1000 / tobler((this.es[i - 1] - this.es[i]) / Math.max(d, 1)) * 60 * K; }
        const q = c.t[last] / fw; this.t = this.t.map(v => v * q); }
      /* 자료의 예상 시간이 순수 계산값의 몇 배인지 */
      { let w = 0; for (let i = 1; i < n; i++) { const d = this.s[i] - this.s[i - 1]; w += d / 1000 / tobler((this.es[i] - this.es[i - 1]) / Math.max(d, 1)) * 60 * K; } this.ratio = this.t[last] / w; }
      this.T = this.t[last];
      this.up = [0]; for (let i = 1; i < n; i++) this.up.push(this.up[i - 1] + Math.max(0, this.es[i] - this.es[i - 1]));
      const m = i => rev ? last - i : i;
      this.pts = c.pts.map(p => ({ i: m(p[0]), name: p[1], k: p[2] })).sort((a, b) => a.i - b.i);
      this.steep = c.D.map(d => ({ a: Math.min(m(d[0]), m(d[1])), b: Math.max(m(d[0]), m(d[1])), max: d[2], txt: d[3] })).sort((a, b) => a.a - b.a);
      this.unsure = c.u.map(d => [Math.min(m(d[0]), m(d[1])), Math.max(m(d[0]), m(d[1]))]);
      this.unknown = (c.v || []).map(d => [Math.min(m(d[0]), m(d[1])), Math.max(m(d[0]), m(d[1]))]);
      this.summit = m(c.summit);
      /* 난이도 색 0 완만 · 1 조금 가파름(10% 이상) · 2 가파름(20% 이상). 비교 페이지와 같은 기준: 점마다 앞뒤 약 30m의 높이 차 ÷ 거리, 선분은 양 끝 중 가파른 쪽 */
      const e0 = c.ele, d = [0], g = []; for (let i = 1; i < n; i++) d.push(d[i - 1] + Math.hypot(this.x[m(i)] - this.x[m(i - 1)], this.y[m(i)] - this.y[m(i - 1)]));
      for (let i = 0, a = 0, b = 0; i < n; i++) { while (d[i] - d[a] > 30 && a < i) a++; while (b < last && d[b] - d[i] < 30) b++; g[m(i)] = Math.abs(e0[b] - e0[a]) / Math.max(1, d[b] - d[a]) * 100; }
      this.grade = []; for (let i = 0; i < last; i++) { const q = Math.max(g[i], g[i + 1]), k = q >= 20 ? 2 : q >= 10 ? 1 : 0, l = this.grade[this.grade.length - 1]; if (l && l[2] === k) l[1] = i + 1; else this.grade.push([i, i + 1, k]); }
    }
    seg(s) { let a = 0, b = this.n - 2; while (a < b) { const m = (a + b + 1) >> 1; this.s[m] <= s ? a = m : b = m - 1; } return a; }
    at(arr, s) { s = Math.max(0, Math.min(this.L, s)); const i = this.seg(s), w = this.s[i + 1] - this.s[i]; return arr[i] + (arr[i + 1] - arr[i]) * (w ? (s - this.s[i]) / w : 0); }
    isUnsure(s) { const i = this.seg(s); return this.unsure.some(u => i >= u[0] && i <= u[1]); }
    /* 코스 위 후보 지점들. 왕복 코스는 오르는 길과 내려가는 길이 겹쳐 둘 이상이 나온다. */
    candidates(px, py, acc, p) {
      const all = []; let dm = Infinity;
      for (let i = 0; i < this.n - 1; i++) {
        const ax = this.x[i], ay = this.y[i], dx = this.x[i + 1] - ax, dy = this.y[i + 1] - ay, l2 = dx * dx + dy * dy;
        const u = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
        const d = Math.hypot(px - ax - u * dx, py - ay - u * dy), l = Math.sqrt(l2) || 1;
        all.push({ s: this.s[i] + u * l, d, tx: dx / l, ty: dy / l }); if (d < dm) dm = d;
      }
      const tol = Math.max(25, Math.min((acc || 15) * 1.5, 45)), out = []; let prevS = -1e9;
      for (const q of all) {
        if (q.d > dm + tol) continue;
        q.k = q.d + (p == null ? 0 : 0.05 * Math.abs(q.s - p));
        if (q.s - prevS > 60) out.push(q); else if (q.k < out[out.length - 1].k) out[out.length - 1] = q;
        prevS = q.s;
      }
      return { dm, list: out };
    }
  }

  /* ── 길 그물: 출발점으로 돌아가는 길 찾기 ── */
  const TRAIL = 0, CLOSED = 4;
  class Net {
    constructor(net, elev, K) {
      this.elev = elev; this.K = K; this.n = net.n; this.a = net.a; this.b = net.b; this.f = net.f.map(v => v & 7); this.ok = net.f.map(v => !!(v & 8)); this.side = net.f.map(v => !!(v & 16));
      this.g = net.g.map(e => { const o = []; let x = 0, y = 0; for (let i = 0; i < e.length; i += 2) { x += e[i]; y += e[i + 1]; o.push([x * 1e-5 * KX, y * 1e-5 * KY]); } return o; });
      this.adj = Array.from({ length: net.n }, () => []);
      this.c = this.g.map((g, i) => { if (this.f[i] === CLOSED) return null; const w = this.walk(g, i); this.adj[this.a[i]].push(i); if (this.a[i] !== this.b[i]) this.adj[this.b[i]].push(i); return w; });
    }
    /* 안내에서 확인 안 된 산길은 두 배로 멀게 쳐서 되도록 피한다 */
    pen(i) { return this.f[i] === TRAIL && !this.ok[i] ? 2 : 1; }
    /* [정방향 분, 역방향 분] */
    walk(g, i) { let L = 0; const h = [this.elev(g[0][0], g[0][1])]; for (let k = 1; k < g.length; k++) L += Math.hypot(g[k][0] - g[k - 1][0], g[k][1] - g[k - 1][1]);
      const e = this.elev(...g[g.length - 1]), n = Math.max(1, Math.round(L / 60)); let up = 0, dn = 0, prev = h[0], acc = 0, k = 1, seg = 0;
      const at = d => { let q = 0; for (let j = 1; j < g.length; j++) { const l = Math.hypot(g[j][0] - g[j - 1][0], g[j][1] - g[j - 1][1]); if (q + l >= d && l > 0) { const u = (d - q) / l; return [g[j - 1][0] + (g[j][0] - g[j - 1][0]) * u, g[j - 1][1] + (g[j][1] - g[j - 1][1]) * u]; } q += l; } return g[g.length - 1]; };
      for (let j = 1; j <= n; j++) { const p = j === n ? e : this.elev(...at(L * j / n)), s = (p - prev) / Math.max(L / n, 8), l = L / n / 1000; up += l / tobler(s); dn += l / tobler(-s); prev = p; }
      return [up * 60 * this.K, dn * 60 * this.K, L]; }
    snap(x, y, max) {
      let best = null;
      for (let i = 0; i < this.g.length; i++) { if (!this.c[i]) continue; const g = this.g[i];
        for (let j = 1; j < g.length; j++) { const ax = g[j - 1][0], ay = g[j - 1][1]; if (Math.min(ax, g[j][0]) - max > x || Math.max(ax, g[j][0]) + max < x || Math.min(ay, g[j][1]) - max > y || Math.max(ay, g[j][1]) + max < y) continue;
          const dx = g[j][0] - ax, dy = g[j][1] - ay, l2 = dx * dx + dy * dy, u = l2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)) : 0, d = Math.hypot(x - ax - u * dx, y - ay - u * dy);
          if (d <= max && (!best || d < best.d)) best = { d, e: i, j, x: ax + u * dx, y: ay + u * dy }; } }
      if (best) { const g = this.g[best.e]; let q = 0; for (let j = 1; j < best.j; j++) q += Math.hypot(g[j][0] - g[j - 1][0], g[j][1] - g[j - 1][1]); q += Math.hypot(best.x - g[best.j - 1][0], best.y - g[best.j - 1][1]); best.u = this.c[best.e][2] ? q / this.c[best.e][2] : 0; }
      return best;
    }
    /* 두 지점 사이 길: { pts: [[x,y,확인됨]], min } 또는 null */
    find(A, B, max = 150) {
      const s = this.snap(A[0], A[1], max), t = this.snap(B[0], B[1], max); if (!s || !t) return null;
      const part = (q, from) => { const g = this.g[q.e]; return from === 0 ? [...g.slice(0, q.j), [q.x, q.y]] : [[q.x, q.y], ...g.slice(q.j)]; }; // 0: a쪽 조각, 1: b쪽 조각
      const c = q => this.c[q.e].map((v, i) => i < 2 ? v * this.pen(q.e) : v);
      const D = new Float64Array(this.n).fill(Infinity), from = new Int32Array(this.n).fill(-1), H = [];
      const push = (d, v) => { let i = H.length; H.push([d, v]); while (i) { const p = (i - 1) >> 1; if (H[p][0] <= H[i][0]) break; [H[p], H[i]] = [H[i], H[p]]; i = p; } };
      const pop = () => { const r = H[0], l = H.pop(); if (H.length) { H[0] = l; let i = 0; for (;;) { let m = i, a = 2 * i + 1; if (a < H.length && H[a][0] < H[m][0]) m = a; if (a + 1 < H.length && H[a + 1][0] < H[m][0]) m = a + 1; if (m === i) break; [H[m], H[i]] = [H[i], H[m]]; i = m; } } return r; };
      const cs = c(s), ct = c(t), relax = (v, d, e) => { if (d < D[v]) { D[v] = d; from[v] = e; push(d, v); } };
      relax(this.a[s.e], cs[1] * s.u, -2); relax(this.b[s.e], cs[0] * (1 - s.u), -3);
      let best = Infinity, end = null; if (s.e === t.e) { best = t.u >= s.u ? cs[0] * (t.u - s.u) : cs[1] * (s.u - t.u); end = 'same'; }
      while (H.length) { const [d, v] = pop(); if (d > D[v]) continue; if (d >= best) break;
        if (v === this.a[t.e] && d + ct[0] * t.u < best) { best = d + ct[0] * t.u; end = [v, 0]; }
        if (v === this.b[t.e] && d + ct[1] * (1 - t.u) < best) { best = d + ct[1] * (1 - t.u); end = [v, 1]; }
        for (const e of this.adj[v]) { const w = this.c[e], p = this.pen(e); if (this.a[e] === v) relax(this.b[e], d + w[0] * p, e); if (this.b[e] === v) relax(this.a[e], d + w[1] * p, e); } }
      if (!end) return null;
      const good = e => this.f[e] !== TRAIL || this.ok[e]; let out = [];
      const add = (pts, e) => { for (const p of pts) out.push([p[0], p[1], good(e)]); };
      if (end === 'same') { const g = this.g[s.e]; add(t.u >= s.u ? [[s.x, s.y], ...g.slice(s.j, t.j), [t.x, t.y]] : [[s.x, s.y], ...g.slice(t.j, s.j).reverse(), [t.x, t.y]], s.e); }
      else { const seq = []; let v = end[0]; while (from[v] >= 0) { const e = from[v], fw = this.b[e] === v && (this.a[e] !== v); seq.push([e, fw]); v = fw ? this.a[e] : this.b[e]; }
        add(from[v] === -2 ? part(s, 0).reverse() : part(s, 1), s.e); for (const [e, fw] of seq.reverse()) add(fw ? this.g[e] : this.g[e].slice().reverse(), e); add(end[1] === 0 ? part(t, 0) : part(t, 1).reverse(), t.e); }
      return out;
    }
    /* 코스가 지나는 갈림길과 갈 방향. 각도는 진행 방향 기준, 오른쪽이 + */
    junctions(r) {
      if (!this.all) { this.all = Array.from({ length: this.n }, () => []); this.g.forEach((g, i) => { if (this.side && this.side[i]) return; this.all[this.a[i]].push([i, 1]); this.all[this.b[i]].push([i, 0]); }); }
      const x0 = Math.min(...r.x) - 20, x1 = Math.max(...r.x) + 20, y0 = Math.min(...r.y) - 20, y1 = Math.max(...r.y) + 20, hits = [];
      const near = (x, y, lo, hi) => { let b = Infinity; for (let i = Math.max(0, r.seg(Math.max(0, lo))); i < r.n - 1 && r.s[i] <= hi; i++) { const dx = r.x[i + 1] - r.x[i], dy = r.y[i + 1] - r.y[i], l2 = dx * dx + dy * dy, u = l2 ? Math.max(0, Math.min(1, ((x - r.x[i]) * dx + (y - r.y[i]) * dy) / l2)) : 0; b = Math.min(b, Math.hypot(x - r.x[i] - u * dx, y - r.y[i] - u * dy)); } return b; };
      const along = (e, fw, d) => { const g = fw ? this.g[e] : this.g[e].slice().reverse(); let q = 0; for (let j = 1; j < g.length; j++) { const l = Math.hypot(g[j][0] - g[j - 1][0], g[j][1] - g[j - 1][1]); if (q + l >= d) { const u = (d - q) / l; return [g[j - 1][0] + (g[j][0] - g[j - 1][0]) * u, g[j - 1][1] + (g[j][1] - g[j - 1][1]) * u]; } q += l; } return g[g.length - 1]; };
      for (let v = 0; v < this.n; v++) {
        const A = this.all[v]; if (A.length < 3) continue; const g0 = this.g[A[0][0]], q = A[0][1] ? g0[0] : g0[g0.length - 1]; if (q[0] < x0 || q[0] > x1 || q[1] < y0 || q[1] > y1) continue;
        /* 이 점을 지나는 때(왕복이면 두 번) */
        let run = null; const pass = [];
        for (let i = 0; i < r.n - 1; i++) { const dx = r.x[i + 1] - r.x[i], dy = r.y[i + 1] - r.y[i], l2 = dx * dx + dy * dy, u = l2 ? Math.max(0, Math.min(1, ((q[0] - r.x[i]) * dx + (q[1] - r.y[i]) * dy) / l2)) : 0, d = Math.hypot(q[0] - r.x[i] - u * dx, q[1] - r.y[i] - u * dy); if (d > 14) { run = null; continue; } const s = r.s[i] + u * Math.sqrt(l2); if (!run) pass.push(run = { s, d }); else if (d < run.d) { run.s = s; run.d = d; } }
        for (const { s } of pass) { if (s < 15 || s > r.L - 25 || r.isUnsure(s)) continue; const wrong = [];
          for (const [e, fw] of A) { const p = along(e, fw, 28), l = Math.hypot(p[0] - q[0], p[1] - q[1]); if (l < 9 || near(p[0], p[1], s - 70, s + 70) < Math.min(11, l * 0.6)) continue; wrong.push({ x: p[0], y: p[1], ang: Math.atan2(p[1] - q[1], p[0] - q[0]), trail: this.f[e] === TRAIL || this.f[e] === CLOSED || this.f[e] === 1, closed: this.f[e] === CLOSED }); }
          if (wrong.length) hits.push({ s, e: s, x: q[0], y: q[1], wrong }); }
      }
      hits.sort((a, b) => a.s - b.s); const out = [], norm = a => { a = (a * 180 / Math.PI + 540) % 360 - 180; return a; };
      for (const h of hits) { const l = out[out.length - 1]; if (l && h.s - l.e < 22) { l.e = h.s; l.wrong.push(...h.wrong); } else out.push({ ...h }); }
      return out.filter(j => {
        const p = s => [r.at(r.x, s), r.at(r.y, s)], a = p(j.s - 25), b = p(j.s), c = p(j.e), d = p(j.e + 25), i = Math.atan2(b[1] - a[1], b[0] - a[0]);
        j.turn = norm(Math.atan2(d[1] - c[1], d[0] - c[0]) - i); for (const w of j.wrong) w.rel = norm(w.ang - i);
        const h = r.at(r.es, j.e + 60) - r.at(r.es, j.e); j.slope = h > 7 ? '오르막' : h < -7 ? '내리막' : '';
        const front = j.wrong.filter(w => Math.abs(w.rel) < 140), rival = front.filter(w => Math.abs(norm((w.rel - j.turn) * Math.PI / 180)) < 45).sort((a, b) => Math.abs(a.rel - j.turn) - Math.abs(b.rel - j.turn))[0];
        const t = Math.abs(j.turn), S = j.turn > 0 ? '오른쪽' : '왼쪽', word = a => { const q = Math.abs(a), z = a > 0 ? '오른쪽' : '왼쪽'; return q < 30 ? '직진' : q < 60 ? `비스듬히 ${z}` : q < 130 ? z : `${z} 뒤로 꺾기`; };
        const many = j.e - j.s > 8, set = front.filter((w, i) => !front.some((v, k) => k < i && Math.abs(v.rel - w.rel) < 12)), pos = set.filter(w => w.rel < j.turn).length, n = set.length + 1;
        j.key = t >= 35 || !!rival || front.some(w => Math.abs(w.rel) < t - 5); /* 헷갈리기 쉬운 곳 */
        if (rival && !many) { j.text = n === 2 ? `${pos ? '오른쪽' : '왼쪽'} 갈래` : n === 3 ? `세 갈래 중 ${['맨 왼쪽', '가운데', '맨 오른쪽'][pos]}` : `왼쪽에서 ${pos + 1}번째 길`; j.not = ''; }
        else { j.text = word(j.turn); const side = [...new Set(set.map(w => Math.abs(w.rel) < 30 ? '곧장 가는 길' : w.rel > 0 ? '오른쪽 길' : '왼쪽 길'))].filter(q => !(t >= 30 ? q === S + ' 길' : q === '곧장 가는 길')); j.not = many ? '갈림길이 이어지니 지도를 보세요' : side.length ? `${side.join(', ')}은 아니에요` : ''; }
        return j.wrong.some(w => w.trail) || j.key;
      });
    }
    /* 걸은 길을 거꾸로. 맴돈 부분은 잘라 내고, 끊긴 부분은 길 그물로 잇는다. track: [x,y,끊김] */
    retrace(track, x, y) {
      const o = [[x, y, true]]; let i = track.length - 1;
      while (i >= 0) { const c = o[o.length - 1]; let j = i; for (let k = 0; k < i; k++) if (Math.hypot(track[k][0] - c[0], track[k][1] - c[1]) < 12) { j = k; break; }
        const q = track[j], d = Math.hypot(q[0] - c[0], q[1] - c[1]);
        const jump = j === i && i + 1 < track.length && track[i + 1][2] && d > 40;
        if (jump) { const f = this.find([c[0], c[1]], [q[0], q[1]], 60); let L = 0; if (f) for (let k = 1; k < f.length; k++) L += Math.hypot(f[k][0] - f[k - 1][0], f[k][1] - f[k - 1][1]); if (f && L < d * 3 + 200) o.push(...f); else { o[o.length - 1][3] = true; o.push([q[0], q[1], false]); i = j - 1; continue; } }
        o.push([q[0], q[1], true]); i = j - 1; }
      return o;
    }
    /* 점 목록을 Route가 읽는 코스 모양으로. places: [이름, x, y, 봉우리?] */
    course(pts, geo, places, startName) {
      const p = pts.filter((q, i) => !i || Math.hypot(q[0] - pts[i - 1][0], q[1] - pts[i - 1][1]) > 0.5); if (p.length < 2) p.push([p[0][0] + 1, p[0][1], true]);
      const s = [0]; for (let i = 1; i < p.length; i++) s.push(s[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
      const L = s[s.length - 1], n = Math.max(3, Math.ceil(L / 20) + 1), x = [], y = [], bad = [], gap = []; let j = 0;
      for (let k = 0; k < n; k++) { const d = L * k / (n - 1); while (j < s.length - 2 && s[j + 1] < d) j++; const w = (d - s[j]) / Math.max(1e-9, s[j + 1] - s[j]); x.push(p[j][0] + (p[j + 1][0] - p[j][0]) * w); y.push(p[j][1] + (p[j + 1][1] - p[j][1]) * w); bad.push(!p[j + 1][2]); gap.push(!!p[j][3]); }
      const ele = x.map((v, i) => Math.round(this.elev(v, y[i]) * 10) / 10), es = ele.map((_, i) => { let a = 0, k = 0; for (let j = Math.max(0, i - 2); j <= Math.min(n - 1, i + 2); j++) { a += ele[j]; k++; } return a / k; }), t = [0];
      for (let i = 1; i < n; i++) { const d = L / (n - 1); t.push(t[i - 1] + d / 1000 / tobler((es[i] - es[i - 1]) / Math.max(d, 1)) * 60 * this.K); }
      const runs = f => { const o = []; f.forEach((v, i) => { if (!v) return; const l = o[o.length - 1]; if (l && i - l[1] <= 1) l[1] = i; else o.push([i, i]); }); return o.map(([a, b]) => [Math.max(0, a - 1), Math.min(n - 1, b)]); };
      const named = []; for (const [name, px, py, k] of places) { let b = 0, bd = 1e9; for (let i = 0; i < n; i++) { const d = Math.hypot(x[i] - px, y[i] - py); if (d < bd) { bd = d; b = i; } } if (bd < 35 && b > 3 && b < n - 4 && !named.some(q => q[1] === name || Math.abs(q[0] - b) < 4)) named.push([b, name, k]); }
      const st = []; { const w = 5; let a = -1; for (let i = w; i < n; i++) { const g = Math.abs(es[i] - es[i - w]) / (L / (n - 1) * w); if (g > 0.25) { if (a >= 0 && i - w <= st[a][1] + 3) st[a][1] = i; else { st.push([i - w, i, 0, '']); a = st.length - 1; } st[a][2] = Math.max(st[a][2], Math.round(g * 100)); } } }
      return { id: 'ret', area: '', name: '출발점으로 돌아가는 길', mode: 'oneway', loop: false, lat: y.map(v => +(geo.N - v / KY).toFixed(6)), lon: x.map(v => +(geo.W + v / KX).toFixed(6)), ele, t: t.map(v => Math.round(v * 100) / 100), summit: 0, off: null,
        pts: [[0, '돌아선 곳', 'p'], ...named, [n - 1, startName, 'p']].sort((a, b) => a[0] - b[0]), S: [], D: st, u: runs(gap), v: runs(bad.map((q, i) => q && !gap[i])) };
    }
  }

  class Tracker {
    constructor(route, st) { this.r = route; Object.assign(this, { p: null, tm: 0, peak: 0, joined: false, off: false, offN: 0, t0: 0, tDone: 0, base: 1, plan: 0, done: false, alts: [], d: null, hist: [], near: null, jump: null, rev0: null, net: null, wr: null, wrong: false }, st || {}); }
    save() { const { p, tm, peak, joined, off, t0, tDone, base, plan, done } = this; return { p, tm, peak, joined, off, t0, tDone, base, plan, done }; }
    /* x,y: 지도 좌표(m), acc: 오차(m), now: ms */
    fix(x, y, acc, now) {
      const r = this.r, ev = [];
      if (acc > 100) return ['weak'];
      this.hist.push([x, y, now]); while (this.hist.length > 2 && (now - this.hist[0][2] > 180e3 || this.hist.length > 240)) this.hist.shift();
      const { dm, list } = r.candidates(x, y, acc, this.p), nearest = list.reduce((a, b) => b.d < a.d ? b : a);
      this.d = dm; this.near = nearest;
      const lim = 40 + Math.min(acc, 60) * 0.7 + (r.isUnsure(nearest.s) ? 100 : r.c.off ? 40 : 0);
      if (dm > lim) {
        this.alts = []; this.offN++;
        if (this.joined && !this.off && this.offN >= 3) { this.off = true; ev.push('off'); }
        return ev;
      }
      /* 다른 길 위에 있고 코스에서 점점 멀어지면, 이탈 기준에 닿기 전에 일찍 알린다 */
      if (this.wrong && dm < 13) { this.wrong = false; this.wr = null; }
      if (this.net && this.joined && !this.off && !this.wrong) {
        const q = dm > 18 && acc <= 20 && !r.isUnsure(nearest.s) ? this.net.snap(x, y, 9) : null;
        if (q && r.candidates(q.x, q.y, 1, null).dm > 16) { if (!this.wr) this.wr = { d: dm, n: 0, now }; this.wr.n++; if (this.wr.n >= 4 && now - this.wr.now >= 6e3 && dm > this.wr.d + 6 && dm > 24) { this.wrong = true; ev.push('wrong'); } }
        else if (dm < 15) this.wr = null;
      }
      if (this.off && dm > lim * 0.7) return ev;
      this.offN = 0;
      if (this.off) { this.off = false; ev.push('back'); }
      const p = this.p == null ? 0 : this.p, el = this.joined ? (now - this.tm) / 60e3 : 0, tp = r.at(r.t, p);
      const cost = q => { const dt = r.at(r.t, q.s) - tp; return (dt < 0 ? -3 * dt : 2 * Math.max(0, dt - el * 1.3 - 1)) + 0.25 * Math.max(0, el - Math.max(0, dt)) + q.d * 0.08; };
      let best = list.reduce((a, b) => cost(b) < cost(a) ? b : a);
      /* 갑자기 먼 구간으로 건너뛰는 결과는 1분 반 넘게 이어질 때만 믿는다 */
      if (this.joined && r.at(r.t, best.s) - tp > el * 2 + 4) {
        if (!this.jump) this.jump = { now, n: 0 };
        if (++this.jump.n < 5 || now - this.jump.now < 90e3) { this.alts = []; return ev; }
      }
      this.jump = null;
      /* 고른 길과 반대로 계속 움직이면 겹친 다른 방향으로 바꾼다 */
      if (this.joined && this.peak - best.s > 60 + Math.min(acc, 40)) {
        if (!this.rev0) this.rev0 = { now, n: 0 }; this.rev0.n++;
        let v = null; for (let i = this.hist.length - 1; i >= 0; i--) { const h = this.hist[i], dx = x - h[0], dy = y - h[1], l = Math.hypot(dx, dy); if (l > 45) { v = [dx / l, dy / l]; break; } }
        const alt = v && this.rev0.n >= 3 && now - this.rev0.now > 40e3 && list.filter(q => Math.abs(q.s - best.s) > 150 && q.tx * v[0] + q.ty * v[1] > 0.4).sort((a, b) => a.d - b.d)[0];
        if (alt && best.tx * v[0] + best.ty * v[1] < -0.2) { best = alt; this.peak = alt.s; this.rev0 = null; ev.push('flip'); }
      } else this.rev0 = null;
      this._go(best, now, ev); this.alts = list.filter(q => Math.abs(q.s - best.s) > 150);
      return ev;
    }
    _go(q, now, ev) {
      const r = this.r;
      if (!this.joined) { this.joined = true; this.t0 = now; this.peak = q.s; this.plan = 0; ev.push('join'); }
      else if (q.s > this.peak) { if (!ev.includes('flip')) this.plan += r.at(r.t, q.s) - r.at(r.t, this.peak); this.peak = q.s; }
      this.p = q.s; this.tm = now;
      if (!this.done && r.L - q.s < 50 && q.s > r.L * 0.5) { this.done = true; this.tDone = now; ev.push('done'); }
    }
    swap() { const q = this.alts[0]; if (!q) return false; const now = this.tm, old = this.p; this.p = q.s; this.peak = q.s; this.done = false; this.alts = [{ ...q, s: old }]; this.tm = now; return true; }
    /* base: 지난 산행에서 얻은 내 속도 배율(없으면 1). 걸을수록 오늘 속도 쪽으로 옮겨 간다 */
    pace() { const b = this.base || 1; if (this.plan < 15) return b; const f = Math.max(0.6, Math.min(2, ((this.done ? this.tDone || this.tm : this.tm) - this.t0) / 60e3 / this.plan)); return b + (f - b) * Math.min(1, this.plan / 45); }
    /* 지금 돌아서서 출발점까지 가는 시간(분) */
    back() {
      const r = this.r, p = this.p || 0; let m = 0, fw = 0;
      const leg = (d, up) => d / 1000 / tobler(up / Math.max(d, 1));
      for (let i = 0; i < r.n - 1; i++) { const d = r.s[i + 1] - r.s[i], up = r.es[i + 1] - r.es[i]; fw += leg(d, up); if (r.s[i] < p) m += leg(d, -up) * Math.min(1, (p - r.s[i]) / Math.max(d, 1e-6)); }
      return m * r.T / fw * this.pace();
    }
    info() {
      const r = this.r, p = this.p || 0, f = this.pace(), tp = r.at(r.t, p), up = r.at(r.up, p);
      const nx = r.pts.find(q => r.s[q.i] > p + 25), sp = r.steep.find(d => r.s[d.b] > p && r.s[d.a] < p + 200);
      const tn = (r.turns || []).find(q => q.e > p - 6);
      return { turn: tn && { ...tn, d: Math.max(0, tn.s - p) }, left: r.L - p, min: (r.T - tp) * f, up: r.up[r.n - 1] - up, pace: f, paced: this.plan >= 15,
        next: nx && { name: nx.name, k: nx.k, d: r.s[nx.i] - p, min: (r.t[nx.i] - tp) * f, up: r.up[nx.i] - up },
        steep: sp && { d: Math.max(0, r.s[sp.a] - p), max: sp.max, txt: sp.txt } };
    }
  }

  /* 일몰 여유 단계: 0 넉넉함, 1 도착이 일몰 30분 전 이후, 2 일몰보다 늦음, 3 이미 해가 짐. 10분 여유가 생겨야 단계를 내린다 */
  function duskLevel(nowMin, etaMin, ss, prev) {
    const lv = m => nowMin >= ss ? 3 : etaMin > ss + m ? 2 : etaMin > ss - 30 + m ? 1 : 0, a = lv(0);
    return a < prev ? Math.max(a, Math.min(prev, lv(-10))) : a;
  }
  /* 지난 산행들의 (걸린 시간 / 예상 시간). 최근 5번, 시험 걷기는 뺌 */
  function pastPace(logs) { const l = logs.filter(q => !q.sim && q.plan >= 15).slice(-5); if (!l.length) return 1; const a = l.reduce((s, q) => s + q.act, 0), b = l.reduce((s, q) => s + q.plan, 0); return Math.max(0.6, Math.min(2, a / b)); }
  /* 일몰(분, 한국시간) — NOAA 간이식 */
  function sunset(date, lat = 37.65, lon = 126.98) {
    const rad = Math.PI / 180, day = Math.floor((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - Date.UTC(date.getFullYear(), 0, 0)) / 864e5);
    const g = 2 * Math.PI / 365 * (day - 1 + 0.25);
    const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
    const de = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
    const ha = Math.acos(Math.cos(90.833 * rad) / (Math.cos(lat * rad) * Math.cos(de)) - Math.tan(lat * rad) * Math.tan(de)) / rad;
    return 720 - 4 * (lon - ha) - eq + 540;
  }
  /* 국가지점번호 (EPSG:5179, 10m 단위) */
  function pointNo(lat, lon) {
    const a = 6378137, f = 1 / 298.257222101, e2 = f * (2 - f), ep = e2 / (1 - e2), k0 = 0.9996, R = Math.PI / 180;
    const M = p => a * ((1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256) * p - (3 * e2 / 8 + 3 * e2 ** 2 / 32 + 45 * e2 ** 3 / 1024) * Math.sin(2 * p) + (15 * e2 ** 2 / 256 + 45 * e2 ** 3 / 1024) * Math.sin(4 * p) - 35 * e2 ** 3 / 3072 * Math.sin(6 * p));
    const p = lat * R, s = Math.sin(p), c = Math.cos(p), T = Math.tan(p) ** 2, C = ep * c * c, A = (lon - 127.5) * R * c, V = a / Math.sqrt(1 - e2 * s * s);
    const E = 1e6 + k0 * V * (A + (1 - T + C) * A ** 3 / 6 + (5 - 18 * T + T * T + 72 * C - 58 * ep) * A ** 5 / 120);
    const N = 2e6 + k0 * (M(p) - M(38 * R) + V * Math.tan(p) * (A * A / 2 + (5 - T + 9 * C + 4 * C * C) * A ** 4 / 24 + (61 - 58 * T + T * T + 600 * C - 330 * ep) * A ** 6 / 720));
    const L = '가나다라마바사아', d = v => String(Math.floor(v % 1e5 / 10)).padStart(4, '0'), i = Math.floor((E - 7e5) / 1e5), j = Math.floor((N - 13e5) / 1e5);
    return L[i] && L[j] ? { t: `${L[i]}${L[j]} ${d(E)} ${d(N)}`, E, N } : null;
  }
  return { Route, Tracker, Net, sunset, duskLevel, pastPace, pointNo, KX, KY };
})();
if (typeof module !== 'undefined') module.exports = Engine;

{
const G = window.GK;
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const topic = id => G.topics.find(t => t.id === id);
const lvlCls = {B:'lvl-b',A:'lvl-a',E:'lvl-e'};
const code = s => topic(s.topic).short + (s.concept ? ' C' : ' ') + s.n;
const ALL = () => { const c = G.community || []; return G.topics.flatMap(t => { const off = G.sessions.filter(x => x.topic === t.id && !(G.hidden && G.hidden.has(x.id))); const up = c.filter(x => x.topic === t.id).sort((a, b) => 'BAE'.indexOf(a.level) - 'BAE'.indexOf(b.level) || a.at - b.at); up.forEach((x, i) => x.n = off.length + i + 1); return off.concat(up); }); };
const isFav = id => !!(window.GKFavs && window.GKFavs.has(id));

/* ---------- Drill diagram renderer (yards; goal line y=0, field runs down) ---------- */
const COL = {y:'#ffd23f', r:'#ef4444', b:'#3b82f6', o:'#fb923c', w:'#ffffff', g:'#22c55e', k:'#111827'};
const ARW = {p:'#0b0f17', s:'#ff2e43', h:'#7fd8ff', r:'#ffffff', g:'#ffe14d', d:'#ffffff'};
const HALO = {p:'#ffffff', s:'#0b1320', h:'#0b1320', r:'#0b1320', g:'#0b1320', d:'#0b1320'};
const ARN = {p:'Pass / roll', s:'Shot', h:'Bubble shot / cross / throw', r:'Player run', g:'GK movement', d:'Dribble'};
const DASH = {p:[0.1, 3.4], r:[5, 4], g:[0.1, 3.6]};
const SW = {p:2.4, s:2.9, h:2.1, r:1.6, g:2.5, d:1.6};
function diagram(src, uid, opts) {
  const lines = String(src).split(/[;\n]/).map(l => l.trim()).filter(Boolean);
  let V = 24, W = 24, top = -3, field = true, setW = 0, setV = 0, full = false, cx = 0, setT = 0;
  const items = [], arrows = [];
  for (const l of lines) {
    const t0 = l.split(/\s+/), who = (t0.find(x => x[0] === '@') || '').slice(1), t = t0.filter(x => x[0] !== '@' && !/^\.[a-z]/i.test(x)), k = t[0], n = t.slice(1).map(Number);
    if (k === 'PV') continue;
    if (k === 'V') { V = n[0]; setV = 1; }
    else if (k === 'W') { W = n[0]; setW = 1; }
    else if (k === 'TOP') { top = n[0]; setT = 1; }
    else if (k === 'CX') cx = n[0] || 0;
    else if (k === 'FULL') full = true;
    else if (k === 'F') field = false;
    else if ('psrgdh'.includes(k) && k.length === 1 && t.length >= 5) arrows.push({who, k, x1:n[0], y1:n[1], x2:n[2], y2:n[3], lab: t[5] && isNaN(n[4]) ? t[5].replace(/^#/, '') : '', bend: t[5] && isNaN(n[4]) ? (t[6] !== undefined ? +t[6] : null) : (t[5] !== undefined ? n[4] : null)});
    else items.push({k, n, t});
  }
  if (full && !setW && !setV) { W = 35; V = 104; if (!setT) top = -4; setW = setV = 1; }
  if (!setW || !setV) {
    let mx = 0, my = 0;
    for (const it of items) { if ('GKSADCOPMNHBTZLQ'.includes(it.k)) { mx = Math.max(mx, Math.abs(it.n[0] || 0), 'ZL'.includes(it.k) ? Math.abs(it.n[2]) : 0); my = Math.max(my, it.n[1] || 0, 'ZL'.includes(it.k) ? it.n[3] : 0); } }
    for (const r of arrows) { mx = Math.max(mx, Math.abs(r.x1), Math.abs(r.x2)); my = Math.max(my, r.y1, r.y2); }
    if (!setW) W = Math.min(25, Math.max(field ? 13 : 10, mx + 3.2));
    if (!setV) V = Math.max(field ? 12 : 9, my + 2.8);
  }
  const z = Math.max(0.95, Math.min(full ? 2.6 : 1.75, W / 14));
  const u = 10, x0 = (cx - W) * u, w = 2 * W * u, y0 = top * u, h = (V - top) * u;
  const X = v => v * u, Y = v => v * u;
  let s = `<svg viewBox="${x0} ${y0} ${w} ${h}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Drill diagram">`;
  s += `<defs>${Object.entries(ARW).map(([k, c]) => `<marker id="m${k}${uid}" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="${k === 's' ? 4 : 4.6}" markerHeight="${k === 's' ? 4 : 4.6}" orient="auto-start-reverse"><path d="M0 0.5L10 5L0 9.5z" fill="${c}"/></marker>`).join('')}<filter id="sh${uid}" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="1" stdDeviation="0.9" flood-color="#000" flood-opacity=".28"/></filter></defs>`;
  s += `<rect x="${x0}" y="${y0}" width="${w}" height="${h}" fill="#3b8d3f"/>`;
  for (let i = Math.floor(top / 3) * 3, j = 0; i < V; i += 3, j++) if (j % 2) s += `<rect x="${x0}" y="${Y(i)}" width="${w}" height="${Y(3)}" fill="#ffffff" opacity=".045"/>`;
  const ln = 'stroke="#ffffff" stroke-opacity=".55" stroke-width="1.1" fill="none"';
  if (full) {
    const L = 100, HW = 32, end = (y, d) => `<rect x="${X(-22)}" y="${Y(d > 0 ? y : y - 18)}" width="${X(44)}" height="${Y(18)}" ${ln}/><rect x="${X(-10)}" y="${Y(d > 0 ? y : y - 6)}" width="${X(20)}" height="${Y(6)}" ${ln}/><circle cx="0" cy="${Y(y + 12 * d)}" r="1.6" fill="#fff" opacity=".6"/><path d="M${X(-8)} ${Y(y + 18 * d)} A${X(10)} ${X(10)} 0 0 ${d > 0 ? 0 : 1} ${X(8)} ${Y(y + 18 * d)}" ${ln}/>`;
    s += `<rect x="${X(-HW)}" y="0" width="${X(2 * HW)}" height="${Y(L)}" ${ln}/><line x1="${X(-HW)}" y1="${Y(L / 2)}" x2="${X(HW)}" y2="${Y(L / 2)}" ${ln}/><circle cx="0" cy="${Y(L / 2)}" r="${X(10)}" ${ln}/><circle cx="0" cy="${Y(L / 2)}" r="1.8" fill="#fff" opacity=".6"/>` + end(0, 1) + end(L, -1);
    for (const [x, y, a1, a2] of [[-HW, 0, 0, 1], [HW, 0, 1, 0], [-HW, L, 1, 0], [HW, L, 0, 1]]) s += `<path d="M${X(x + (x < 0 ? 1 : -1))} ${Y(y)} A${X(1)} ${X(1)} 0 0 ${y ? a2 : a1} ${X(x)} ${Y(y + (y ? -1 : 1))}" ${ln}/>`;
  } else if (field) {
    s += `<line x1="${x0}" y1="0" x2="${x0 + w}" y2="0" ${ln}/>`;
    s += `<rect x="${X(-22)}" y="0" width="${X(44)}" height="${Y(18)}" ${ln}/>`;
    s += `<rect x="${X(-10)}" y="0" width="${X(20)}" height="${Y(6)}" ${ln}/>`;
    s += `<circle cx="0" cy="${Y(12)}" r="1.6" fill="#fff" opacity=".6"/>`;
    s += `<path d="M${X(-8)} ${Y(18)} A${X(10)} ${X(10)} 0 0 0 ${X(8)} ${Y(18)}" ${ln}/>`;
  }
  const pts = [];
  const goal = (x, y, rot, gw, gd) => {
    let g = `<g transform="translate(${X(x)} ${Y(y)}) rotate(${rot})">`;
    g += `<rect x="${X(-gw / 2)}" y="${Y(-gd)}" width="${X(gw)}" height="${Y(gd)}" fill="#ffffff2e"/>`;
    for (let i = -gw / 2 + 0.5; i < gw / 2; i += 0.5) g += `<line x1="${X(i)}" y1="${Y(-gd)}" x2="${X(i)}" y2="0" stroke="#fff" stroke-opacity=".28" stroke-width=".7"/>`;
    for (let j = -gd + 0.5; j < 0; j += 0.5) g += `<line x1="${X(-gw / 2)}" y1="${Y(j)}" x2="${X(gw / 2)}" y2="${Y(j)}" stroke="#fff" stroke-opacity=".28" stroke-width=".7"/>`;
    g += `<path d="M${X(-gw / 2)} 0V${Y(-gd)}H${X(gw / 2)}V0" fill="none" stroke="#fff" stroke-width="1.1"/><line x1="${X(-gw / 2) - 1}" y1="0" x2="${X(gw / 2) + 1}" y2="0" stroke="#fff" stroke-width="2.8" stroke-linecap="round"/>`;
    return g + '</g>';
  };
  const player = (x, y, fill, txt, lab, ring, tri) => { pts.push([x, y]); return `<g filter="url(#sh${uid})" data-pl="${esc(lab)}" data-x="${x}" data-y="${y}">${tri ? `<path d="M${X(x)} ${Y(y) + (tri === 'down' ? 10 : -10) * z}L${X(x) + 9.6 * z} ${Y(y) - (tri === 'down' ? 7 : -7) * z}H${X(x) - 9.6 * z}Z" fill="${fill}" stroke="${ring}" stroke-width="${1.4 * z}" stroke-linejoin="round"/>` : `<circle cx="${X(x)}" cy="${Y(y)}" r="${8.2 * z}" fill="${fill}" stroke="${ring}" stroke-width="${1.4 * z}"/>`}<text x="${X(x)}" y="${Y(y) + (tri === 'down' ? 0.8 : tri ? 4.2 : 2.6) * z}" text-anchor="middle" font-size="${(lab.length > 2 ? 5.6 : 7) * z}" font-weight="700" font-family="Barlow,Arial,sans-serif" fill="${txt}">${esc(lab)}</text></g>`; };
  let back = '', front = '';
  if (full) back += goal(0, 100, 180, 8, 2);
  for (const it of items) {
    const [a = 0, b = 0, c = 0] = it.n, lab = it.t[3] || '';
    switch (it.k) {
      case 'G': back += goal(a || 0, b || 0, c || 0, 8, 2); break;
      case 'N': back += goal(a, b, c, 4, 1.2); break;
      case 'Z': back += `<rect x="${X(Math.min(a, c))}" y="${Y(Math.min(b, it.n[3]))}" width="${X(Math.abs(c - a))}" height="${Y(Math.abs(it.n[3] - b))}" rx="3" fill="#ffffff1f" stroke="#ffffff" stroke-opacity=".7" stroke-dasharray="5 4" stroke-width="1.2"/>`; break;
      case 'K': front += player(a, b, '#ffd23f', '#1a1a1a', lab || 'GK', '#ffffff'); break;
      case 'S': front += player(a, b, '#1f4fd1', '#fff', lab || 'S', '#ffffff'); break;
      case 'A': front += player(a, b, '#d62828', '#fff', lab || 'A', '#ffffff', opts && opts.triA); break;
      case 'D': front += player(a, b, '#ffffff', '#1a1a1a', lab || 'D', '#1f2937'); break;
      case 'C': { const cc = COL[it.t[3]] || COL.o; back += `<g transform="translate(${X(a)} ${Y(b)}) scale(${0.72 * z})" filter="url(#sh${uid})"><rect x="-4.3" y="1.9" width="8.6" height="1.5" rx=".6" fill="${cc}" stroke="#00000066" stroke-width=".35"/><path d="M-2.9 2.2L-0.85 -4.4Q0 -5.4 0.85 -4.4L2.9 2.2Z" fill="${cc}" stroke="#00000066" stroke-width=".35" stroke-linejoin="round"/><path d="M-1.75 -1.7H1.75L2.15 -0.3H-2.15Z" fill="#fff" fill-opacity=".9"/></g>`; break; }
      case 'O': back += `<ellipse cx="${X(a)}" cy="${Y(b)}" rx="${3.6 * z}" ry="${2.4 * z}" fill="${COL[it.t[3]] || COL.y}" stroke="#00000055" stroke-width=".8"/>`; break;
      case 'P': back += `<g filter="url(#sh${uid})"><circle cx="${X(a)}" cy="${Y(b)}" r="${3 * z}" fill="#ffd23f" stroke="#1a1a1a" stroke-width="${1.2 * z}"/><circle cx="${X(a)}" cy="${Y(b)}" r="${z}" fill="#1a1a1a"/></g>`; pts.push([a, b]); break;
      case 'M': back += `<g transform="translate(${X(a)} ${Y(b)}) scale(${z})" filter="url(#sh${uid})"><path d="M-4.2 6.5V-0.6a4.2 4.2 0 0 1 8.4 0V6.5z" fill="#22303f" stroke="#fff" stroke-width=".9"/><circle cx="0" cy="-6.5" r="2.9" fill="#22303f" stroke="#fff" stroke-width=".9"/></g>`; pts.push([a, b]); break;
      case 'H': back += `<g transform="translate(${X(a)} ${Y(b)}) rotate(${c}) scale(${z})" filter="url(#sh${uid})"><rect x="-8" y="-1.4" width="16" height="2.8" rx="1.4" fill="#f97316"/><rect x="-9" y="-3" width="2.2" height="6" rx=".8" fill="#fff"/><rect x="6.8" y="-3" width="2.2" height="6" rx=".8" fill="#fff"/></g>`; break;
      case 'L': back += `<line x1="${X(a)}" y1="${Y(b)}" x2="${X(c)}" y2="${Y(it.n[3])}" stroke="#fff" stroke-opacity=".85" stroke-width="${1.1 * z}" stroke-dasharray="${3 * z} ${2.5 * z}"/>`; break;
      case 'Q': front += `<g><circle cx="${X(a)}" cy="${Y(b)}" r="${5.6 * z}" fill="#0d1726" stroke="#fff" stroke-width="${1.1 * z}"/><text x="${X(a)}" y="${Y(b) + 2.5 * z}" text-anchor="middle" font-size="${(lab.length > 1 ? 5.4 : 7) * z}" font-weight="700" font-family="Barlow,Arial,sans-serif" fill="#fff">${esc(lab.replace(/^#/, ''))}</text></g>`; break;
      case 'B': front += `<circle data-ball="1" cx="${X(a)}" cy="${Y(b)}" r="${2.6 * z}" fill="#fff" stroke="#1a1a1a" stroke-width="${0.9 * z}"/>`; break;
      case 'T': front += `<text x="${X(a)}" y="${Y(b)}" text-anchor="middle" font-size="${7 * z}" font-weight="600" font-family="Barlow,Arial,sans-serif" fill="#fff" stroke="#0b1320" stroke-width="${2.4 * z}" paint-order="stroke">${esc(it.t.slice(3).join(' '))}</text>`; break;
    }
  }
  let arr = '', labs = '';
  const placed = [], drawn = [];
  const near = (x, y) => pts.some(p => Math.hypot(p[0] - x, p[1] - y) < 0.4);
  let ai = -1;
  for (const r of arrows) {
    ai++;
    let {x1, y1, x2, y2} = r;
    const L0 = Math.hypot(x2 - x1, y2 - y1) || 1, ux = (x2 - x1) / L0, uy = (y2 - y1) / L0;
    if (near(x1, y1)) { x1 += ux * 0.95 * z; y1 += uy * 0.95 * z; }
    if (near(x2, y2)) { x2 -= ux * 1.1 * z; y2 -= uy * 1.1 * z; }
    let bend = r.bend ?? 0;
    if (r.bend == null) { const tw = drawn.filter(o => (Math.hypot(o[0] - r.x1, o[1] - r.y1) < 1.6 && Math.hypot(o[2] - r.x2, o[3] - r.y2) < 1.6) || (Math.hypot(o[0] - r.x2, o[1] - r.y2) < 1.6 && Math.hypot(o[2] - r.x1, o[3] - r.y1) < 1.6) || (Math.hypot(o[2] - r.x2, o[3] - r.y2) < 1.6 && Math.abs(Math.atan2(o[3] - o[1], o[2] - o[0]) - Math.atan2(r.y2 - r.y1, r.x2 - r.x1)) < 0.25)).length; if (tw) bend = 0.9 * z * tw; }
    drawn.push([r.x1, r.y1, r.x2, r.y2]);
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, nx = -uy, ny = ux;
    const cx = mx + nx * bend, cy = my + ny * bend;
    const col = ARW[r.k], m = `marker-end="url(#m${r.k}${uid})"`;
    const Q = tt => [(1 - tt) ** 2 * x1 + 2 * (1 - tt) * tt * cx + tt * tt * x2, (1 - tt) ** 2 * y1 + 2 * (1 - tt) * tt * cy + tt * tt * y2];
    arr += `<g data-ai="${ai}" data-k="${r.k}" data-lab="${esc(r.lab)}" data-who="${esc(r.who || '')}" data-q="${[r.x1, r.y1, cx, cy, r.x2, r.y2].map(v => +v.toFixed(2)).join(' ')}">`;
    if (r.k === 'd') {
      const L = Math.hypot(x2 - x1, y2 - y1);
      let d = '';
      for (let i = 0; i <= 48; i++) {
        const tt = i / 48, [bx, by] = Q(tt), off = i < 44 ? Math.sin(tt * L * 2.4 / z) * 0.3 * z : 0;
        d += (i ? 'L' : 'M') + X(bx + nx * off).toFixed(1) + ' ' + Y(by + ny * off).toFixed(1);
      }
      arr += `<path d="${d}" stroke="${HALO.d}" stroke-opacity=".45" stroke-width="${(SW.d + 1.8) * z}" fill="none" stroke-linejoin="round"/><path d="${d}" stroke="${col}" stroke-width="${SW.d * z}" fill="none" stroke-linejoin="round" ${m}/>`;
    } else {
      const pd = `M${X(x1)} ${Y(y1)} Q${X(cx)} ${Y(cy)} ${X(x2)} ${Y(y2)}`, da = DASH[r.k] ? `stroke-dasharray="${DASH[r.k].map(v => (v * z).toFixed(2)).join(' ')}"` : '';
      arr += `<path d="${pd}" stroke="${HALO[r.k]}" stroke-opacity="${r.k === 'p' ? .5 : .45}" stroke-width="${(SW[r.k] + 1.8) * z}" fill="none" ${da} stroke-linecap="round"/><path d="${pd}" stroke="${col}" stroke-width="${SW[r.k] * z}" fill="none" ${da} ${m} stroke-linecap="round"/>`;
    }
    arr += '</g>';
    if (r.lab) {
      let best = null, bestScore = -1;
      for (const tt of [0.5, 0.38, 0.62, 0.28, 0.72, 0.2, 0.8]) for (const side of [1, -1]) for (const off of [0.95 * z, 1.5 * z]) {
        const [bx, by] = Q(tt), lx = bx + nx * off * side, ly = by + ny * off * side;
        const dp = Math.min(99, ...pts.map(p => Math.hypot(p[0] - lx, p[1] - ly)));
        const dl = Math.min(99, ...placed.map(p => Math.hypot(p[0] - lx, p[1] - ly)));
        const sc = Math.min(dp / (1.55 * z), dl / (1.25 * z), 1);
        if (sc > bestScore + 1e-6) { bestScore = sc; best = [lx, ly]; }
        if (sc >= 1) break;
      }
      placed.push(best);
      labs += `<g data-al="${ai}"><circle cx="${X(best[0])}" cy="${Y(best[1])}" r="${4.9 * z}" fill="#0d1726" stroke="${col}" stroke-width="${z}"/><text x="${X(best[0])}" y="${Y(best[1]) + 2.2 * z}" text-anchor="middle" font-size="${(r.lab.length > 1 ? 5 : 6.3) * z}" font-weight="700" font-family="Barlow,Arial,sans-serif" fill="#fff">${esc(r.lab)}</text></g>`;
    }
  }
  return {svg: s + back + arr + front + labs + (opts && opts.overlay ? opts.overlay({X, Y, z, W, V, top}) : '') + '</svg>', used: [...new Set(arrows.map(a => a.k))], view: {W, V, top, z, cx, full}};
}
let uidN = 0; window.GKdiagram = diagram;
// A diagram's picture, with the pitch view switch when the coach turned the 3D pitch view on.
const dgBox = (svg, src) => window.GKPitch ? window.GKPitch.wrap(svg, src) : `<div class="dg">${svg}</div>`;
const SWC = {p:'#0b0f17', s:'#e11d2e', h:'#1ea7e8', r:'#475569', g:'#c99a00', d:'#334155'};
const swatch = k => `<svg width="28" height="10" viewBox="0 0 28 10" aria-hidden="true">${k === 'd' ? `<path d="M1 5q3 -4 6 0t6 0 6 0" stroke="${SWC.d}" stroke-width="1.6" fill="none"/>` : `<line x1="1.5" y1="5" x2="20" y2="5" stroke="${SWC[k]}" stroke-width="${k === 's' ? 2.8 : k === 'g' || k === 'p' ? 2.4 : 1.9}" stroke-linecap="round" ${k === 'r' ? 'stroke-dasharray="4 3"' : k === 'g' || k === 'p' ? 'stroke-dasharray="0.1 3.6"' : ''}/>`}<path d="M20 1.5L27 5L20 8.5z" fill="${SWC[k]}"/></svg>`;
const dg = (src, cap, key) => {
  if (!src && !key) return '';
  const d = diagram(src || 'G', ++uidN);
  return `<figure class="dwrap"${key ? ` data-k="${key}"` : ''}>${dgBox(d.svg, src)}${key ? '<button class="dgedit" hidden>Edit diagram</button>' : ''}<figcaption class="leg">${d.used.map(k => `<span>${swatch(k)}${esc(ARN[k])}</span>`).join('')}</figcaption>${cap ? `<div class="dcap">${esc(cap)}</div>` : ''}</figure>`;
};
const fmt = s => esc(s).replace(/^([A-H](?:\d)?|S\d|P\d|R\d|\d)\s*[:—–-]\s/, '<span class="lbl">$1</span>');
const steps = a => a && a.length ? `<ol class="steps">${a.map(x => `<li>${fmt(x)}</li>`).join('')}</ol>` : '';
const list = a => a && a.length ? `<ul>${a.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
const cp = (a, h = 'Coaching points') => a && a.length ? `<div class="cp"><b>${h}</b>${list(a)}</div>` : '';

/* ---------- Views ---------- */
let fLevel = 'all', fq = '', mode = 'group', curTopic = null, fVer = false;
const isVer = s => !s.up || !!(G.verified && G.verified.has(s.up.uid));
const open = new Set();
const isOne = s => s.fmt === 'one';
const pool = () => ALL().filter(s => isOne(s) === (mode === 'one') && (!fVer || isVer(s)));
const tHref = id => (mode === 'one' ? '#one-topic-' : '#topic-') + id;
const homeHref = () => mode === 'one' ? '#one' : '#group';
const sortS = a => a.slice().sort((x, y) => (!!x.up - !!y.up) || ((y.at || 0) - (x.at || 0)) || (x.n || 0) - (y.n || 0));
function card(s, meta) {
  const t = topic(s.topic), lv = G.levels[s.level];
  return `<a class="card${isFav(s.id) ? ' fav' : ''}" href="#${s.id}" style="--tc:${t.color}">${meta ? `<span class="no">${esc(t.name)} · ${esc(lv.name)}</span>` : ''}${s.up ? (isVer(s) ? '<em class="ctag up vtag">✓ Verified coach</em>' : '<em class="ctag up">Coach session</em>') : '<em class="ctag up vtag">✓ Verified</em>'}<h3>${esc(s.title)}</h3><div class="tags">${esc(s.subs.join(' · '))}</div>${s.author ? `<div class="by">by ${esc(s.author)}</div>` : ''}</a>`;
}
function home(m) {
  if (m) mode = m;
  const one = mode === 'one', n = pool().length;
  const head = one ? 'Goalkeeper Sessions for 1-2 players' : 'Goalkeeper Sessions for 3-6 players';
  const intro = one ? 'For coaches working with one or two goalkeepers. Same topics and levels as the group sessions, with the coach serving so every rep belongs to the keeper. Add your own with Design a session and they land here.' : G.intro;
  const tchips = [[null, 'All topics'], ...G.topics.map(t => [t.id, t.name])].map(([id, nm]) => `<a class="chip" href="${id ? tHref(id) : homeHref()}" aria-pressed="${curTopic === id}">${esc(nm)}</a>`).join('');
  const lchips = [['all', 'All levels'], ...Object.entries(G.levels).map(([k, v]) => [k, v.name])].map(([id, nm]) => `<button class="chip" data-l="${id}" aria-pressed="${fLevel === id}">${esc(nm)}</button>`).join('');
  $('#view').innerHTML = `<section class="hero${curTopic ? ' compact' : ''}"><div class="wrap"><h1>${head}</h1><p>${esc(intro)}</p>${one && !n ? '<div class="onebar"><span>No 1-on-1 sessions yet.</span><a class="btn" href="#design-new-one">Design one</a></div>' : ''}<div class="filters tfil">${tchips}</div><div class="filters">${curTopic ? `<a href="${homeHref()}" class="backbtn" aria-label="Back to all topics"><svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M16 10H4M9.5 4.5 4 10l5.5 5.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg></a>` : ''}${lchips}<button class="chip vchip" id="fver" aria-pressed="${fVer}">✓ Verified sessions</button><input class="search" id="q" type="search" placeholder="Search sessions, drills or coaches" value="${esc(fq)}" aria-label="Search sessions"></div></div></section><section class="wrap" id="mx"></section>`;
  matrix();
  document.querySelectorAll('[data-l]').forEach(b => b.onclick = () => { fLevel = b.dataset.l; document.querySelectorAll('[data-l]').forEach(x => x.setAttribute('aria-pressed', x === b)); matrix(); });
  const q = $('#q'); q.oninput = () => { fq = q.value; matrix(); };
  $('#fver').onclick = () => { fVer = !fVer; home(); };
}
function landing() {
  const all = ALL(), grp = all.filter(s => !isOne(s)), one = all.filter(isOne), coach = all.filter(s => s.up).sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 4);
  const pl = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const feat = G.sessions.find(x => x.id === 'cr-1') || G.sessions[0];
  const heroDg = feat ? diagram(feat.tech.progs[0].dg, 'hero').svg : '';
  const board = diagram('FULL;G;K 0 3 GK;S -16 16 2;S 16 16 3;S -20 30 4;S 0 28 5;S 20 30 6;S 0 42 7;A 0 58 7;A -20 70 6;A 0 72 5;A 20 70 4;A -16 84 3;A 16 84 2;K 0 97 GK;B 0 50;r 0 42 10 52 #1;p 0 28 0 41', 'hboard', {triA: true}).svg;
  $('#view').innerHTML = `<section class="hhero"><div class="wrap hhgrid">
    <div class="hhtext">
     <span class="hkick">Goalkeeper training</span>
     <h1>Built for goalkeeper development.</h1>
     <p>Ready-to-run plans for groups and 1-on-1s, with clear drill diagrams, a tactics board, and tools to design or upload your own.</p>
     <div class="hcta"><a class="btn pri" href="#group">Browse group sessions</a><a class="btn hghost" href="#one">1-on-1 sessions</a></div>
    </div>
    <a class="hhpic" href="#${feat ? feat.id : 'group'}" aria-label="Open the featured session">${heroDg}<span class="hhcap">Featured · ${feat ? esc(feat.title) : ''}</span></a>
   </div></section>
   <section class="wrap hsec hband"><div class="hbtext"><span class="hkick dark">Tactics board</span><h2>Visualize every situation.</h2><p>Drop two teams on a full pitch in one tap, drag players and the ball, and sketch runs with the pen. Save boards to use again.</p><a class="btn pri" href="#tactics">Open the tactics board</a></div><a class="hbpic" href="#tactics" aria-label="Open the tactics board">${board}</a></section>
   <section class="wrap hsec hband hband2"><div class="hbtext"><span class="hkick dark">Your sessions</span><h2>Bring your own plans.</h2><p>Design a session step by step with diagrams, or let AI build one from your photos, PDFs or a YouTube video. Verified coaches get a badge on everything they publish.</p><div class="hcta left"><a class="btn pri" href="#design">Design a session</a></div></div>
    <div class="hsteps"><div><b>1</b><span>Plan the warm-up, technical work and in-goal game</span></div><div><b>2</b><span>Draw each drill on the pitch</span></div><div><b>3</b><span>Publish it for every coach</span></div></div></section>
   ${coach.length ? `<section class="wrap hsec"><div class="hsech"><h2>Latest from coaches</h2></div><div class="slist">${coach.map(s => card(s, true)).join('')}</div></section>` : ''}
   <section class="wrap hsec hlinks"><a href="#principles">Principles and coaching language →</a><a href="#key">Diagram key →</a></section>`;
}
function matrix() {
  const mx = $('#mx'); if (!mx) return;
  const q = fq.trim().toLowerCase();
  const hit = s => !q || JSON.stringify([s.title, s.subs, s.author, s.objective, s.tech, s.game]).toLowerCase().includes(q);
  const L = Object.entries(G.levels).filter(([k]) => fLevel === 'all' || fLevel === k);
  const P = pool().filter(s => (fLevel === 'all' || s.level === fLevel) && (!curTopic || s.topic === curTopic));
  if (q) {
    const r = sortS(P.filter(hit));
    mx.innerHTML = `<div class="rhead"><h2>${r.length} result${r.length === 1 ? '' : 's'} for “${esc(fq.trim())}”${curTopic ? ` in ${esc(topic(curTopic).name)}` : ''}</h2></div>` + (r.length ? `<div class="slist">${r.map(s => card(s, true)).join('')}</div>` : '<div class="empty">No sessions match that search.</div>');
    return;
  }
  if (!curTopic) {
    mx.innerHTML = `<div class="tiles">${G.topics.map(t => {
      const ss = P.filter(s => s.topic === t.id), cnt = L.map(([k, v]) => `<span style="--lc:var(--${k.toLowerCase()})"><i></i>${esc(v.name)} <b>${ss.filter(s => s.level === k).length}</b></span>`).join('');
      return `<a class="tile" href="${tHref(t.id)}" style="--tc:${t.color}"><div class="tt"><h2>${esc(t.name)}</h2><span class="tn">${ss.length} session${ss.length === 1 ? '' : 's'}</span></div><p>${esc(t.subs)}</p><div class="tcount">${cnt}</div></a>`;
    }).join('')}</div>`;
    return;
  }
  const t = topic(curTopic);
  let h = `<div class="tphead" style="--tc:${t.color}"><h2>${esc(t.name)}</h2><p>${esc(t.subs)}</p>${window.GKQuiz && GKQuiz.count(t.id) ? `<a class="btn ghost sm tpquiz" href="#quiz-${t.id}">Take the ${esc(t.name)} quiz →</a>` : ''}</div>`;
  for (const [k, v] of L) {
    const ss = sortS(P.filter(s => s.level === k)), key = mode + curTopic + k, LIM = 6, all = open.has(key);
    h += `<section class="lvsec" style="--lc:var(--${k.toLowerCase()})"><h3>${esc(v.name)} <span>${ss.length}</span></h3>${ss.length ? `<div class="slist">${(all ? ss : ss.slice(0, LIM)).map(s => card(s)).join('')}</div>${ss.length > LIM ? `<button class="btn ghost more" data-more="${key}">${all ? 'Show fewer' : `Show all ${ss.length}`}</button>` : ''}` : `<p class="small none">No ${esc(v.name.toLowerCase())} sessions yet.</p>`}</section>`;
  }
  mx.innerHTML = h;
  mx.querySelectorAll('[data-more]').forEach(b => b.onclick = () => { const k = b.dataset.more; open.has(k) ? open.delete(k) : open.add(k); matrix(); });
}
function session(s) {
  $('#view').innerHTML = sheetHTML(s, false);
  bindSheet(s);
}
function savePDF(s) {
  const t0 = document.title;
  document.title = ('GK Technique - ' + s.title).replace(/[^\w\s.-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90);
  document.documentElement.classList.add('printing');
  const done = () => { document.title = t0; document.documentElement.classList.remove('printing'); removeEventListener('afterprint', done); };
  addEventListener('afterprint', done);
  try { window.print(); } catch (e) {}
  setTimeout(() => { if (!matchMedia('print').matches) done(); }, 1500);
}
// A video clip this browser can't show (e.g. an iPhone HEVC video on Windows) plays sound over a black picture: say so.
// Media events don't bubble, so listen in the capture phase for every clip on any page, editor included.
(() => {
  const note = v => { if (!v.closest || !v.closest('.clip, .dzclip') || v.dataset.warned) return; v.dataset.warned = '1'; const p = document.createElement('span'); p.className = 'clipwarn'; p.textContent = 'This browser can\'t show this clip (iPhone HEVC format). It plays on phones. To fix it, remove it and add it again from an iPhone or iPad, which converts it.'; v.after(p); };
  document.addEventListener('error', e => { if (e.target.tagName === 'VIDEO') note(e.target); }, true);
  document.addEventListener('loadeddata', e => { if (e.target.tagName === 'VIDEO' && !e.target.videoWidth) note(e.target); }, true);
})();
function bindSheet(s) {
  const fb = $('#favbtn'); if (fb) fb.onclick = () => window.GKFavs && window.GKFavs.toggle(s.id);
  document.querySelectorAll('[data-go]').forEach(a => a.onclick = e => { e.preventDefault(); document.getElementById(a.dataset.go)?.scrollIntoView({behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth'}); });
  const pb = $('#pdfbtn'); if (pb) pb.onclick = () => savePDF(s);

  if (s.up && G.hooks && G.hooks.afterSession) G.hooks.afterSession(s);
  if (G.hooks && G.hooks.afterSheet) G.hooks.afterSheet(s);
}
function sheetHTML(s, preview) {
  const t = topic(s.topic), lv = G.levels[s.level];
  const wu = s.warm && (G.warmups.find(w => w.id === s.warm.id) || (s.warm.id === 'custom' && s.warm.name ? {name: s.warm.name} : null));
  const same = ALL().filter(x => x.topic === s.topic && isOne(x) === isOne(s)), i = same.indexOf(s);
  const prev = i < 0 ? null : same[i - 1], next = i < 0 ? null : same[i + 1];
  const en = s.end && s.end.name ? s.end : null;
  const P = s.tech.progs, gm = s.game, ov = (G.ovr && G.ovr[s.id]) || {};
  // A coach's video clip plays right under the diagram, on the same page.
  const mmss = n => Math.floor(n / 60) + ':' + String(Math.round(n % 60)).padStart(2, '0');
  const withClip = (fig, b) => b && b.vid && b.vid.url ? fig.replace(/<\/figure>$/, `<div class="clip"><video src="${esc(b.vid.url)}" controls playsinline preload="metadata" aria-label="Video clip: ${esc(b.name || 'activity')}"></video><span>▶ Video clip${b.vid.dur ? ' · ' + mmss(b.vid.dur) : ''}</span></div></figure>`) : fig;
  const prog = (p, j) => `<div class="prog" id="p${j + 1}"><div class="ph"><span class="pn">P${j + 1}</span><h3>${esc(p.name.replace(/^P\d\s*·\s*/, ''))}</h3>${p.min ? `<span class="pmin">${esc(p.min)}</span>` : ''}</div><div class="ptxt">${p.setup ? `<p class="setup">${esc(p.setup)}</p>` : ''}${steps(p.seq)}${p.reps ? `<p class="reps"><b>Reps</b> ${esc(p.reps)}</p>` : ''}${cp(p.cp)}</div>${withClip(dg(ov['p' + j] || p.dg, p.cap, 'p' + j), p)}</div>`;
  const nav = `<div class="pnav">${prev ? `<a href="#${prev.id}" class="pv">← ${esc(prev.title)}</a>` : '<span></span>'}${s.up && s.up.priv ? '<a href="#library">My library</a>' : `<a href="${(isOne(s) ? '#one-topic-' : '#topic-') + s.topic}">All ${esc(t.name)}</a>`}${next ? `<a href="#${next.id}" class="nx">${esc(next.title)} →</a>` : '<span></span>'}</div>`;
  const tmin = s.tech.min || '~20 min', gmin = gm && gm.min || '~20 min';
  const extras = [s.dist && `<div class="cp"><b>Distribution link</b>${esc(s.dist)}</div>`, s.q && `<div class="cp"><b>Questions to ask the GK</b>${list(s.q)}</div>`, s.easier && `<div class="cp ez"><b>Make it easier</b>${esc(s.easier)}</div>`, s.harder && `<div class="cp hd"><b>Make it harder</b>${esc(s.harder)}</div>`].filter(Boolean).join('');
  return `<article class="sheet${preview ? ' preview' : ''}" style="--tc:${t.color}">
  <div class="sh-head">${preview ? '' : nav}<div class="meta"><span class="pill">${esc(t.name)}</span><span class="pill lv">${esc(lv.name)} · ${esc(lv.who)}</span>${s.moment ? `<span class="pill">${esc(s.moment)}</span>` : ''}${isOne(s) ? '<span class="pill onepill">1-on-1 · 1–2 GKs</span>' : ''}${s.concept ? '<span class="pill cpill">Concept for review</span>' : ''}${s.up && s.up.priv ? '<span class="pill privpill">Private</span>' : ''}${preview ? '' : `<button class="favbtn" id="favbtn" type="button" aria-pressed="${isFav(s.id)}">${isFav(s.id) ? '★ Favorited' : '☆ Favorite'}</button>`}${preview ? '' : '<button class="pdfbtn" id="pdfbtn" type="button"><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2v8M4.5 6.5 8 10l3.5-3.5M3 13h10" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>Download PDF</button>'}${s.up ? (isVer(s) ? '<span class="pill cpill vpill">✓ Verified coach</span>' : '<span class="pill cpill">Coach session</span>') : '<span class="pill cpill vpill">✓ Verified</span>'}</div><h1>${esc(s.title)}</h1><p>${esc(s.objective)}</p></div>
  <nav class="flow" aria-label="Session plan">
   <a href="#" data-go="wu" style="flex:1.2"><small>5–10 min</small><b>Warm-up game</b><span>${wu ? esc(wu.name) : 'Coach\'s choice'}</span></a>
   <a href="#" data-go="tech" style="flex:3"><small>${esc(tmin)}</small><b>Technical</b><span>${P.length} progression${P.length > 1 ? 's' : ''}</span></a>
   ${gm ? `<a href="#" data-go="game" style="flex:3"><small>${esc(gmin)}</small><b>In goal</b><span>${esc(gm.name)}</span></a>` : `<a href="#" data-go="tech" style="flex:3"><small>~20 min</small><b>In goal</b><span>Not in this plan</span></a>`}
   ${en ? `<a href="#" data-go="end" style="flex:1.2"><small>${esc(en.min || '5–10 min')}</small><b>End game</b><span>${esc(en.name)}</span></a>` : ''}
  </nav>
  <div class="sh-body">
   <div class="facts"><div><h4>Focus</h4><p>${esc(s.subs.join(' · '))}</p></div><div><h4>Equipment</h4><p>${esc(s.equip)}</p></div>${s.author && (!s.up || preview) ? `<div><h4>Designed by</h4><p>${esc(s.author)}</p></div>` : ''}${s.up && !preview ? `<div><h4>${s.author ? 'Designed by' : 'Uploaded by'}</h4><p id="upby">…</p><div id="upfiles"></div></div>` : ''}</div>${s.up && !preview ? '<div id="upact" class="upact"></div>' : ''}
   <section class="block wu" id="wu"><div class="bh"><h2>Warm-up game</h2><span class="min">5–10 min</span></div><p class="wline">${wu ? `<b>${esc(wu.name)}</b>${s.warm.note ? ` — ${esc(s.warm.note)}` : ''}` : 'No warm-up game in this plan. Coach\'s choice.'}</p></section>
   <section class="block" id="tech"><div class="bh"><h2>Technical</h2><span class="min">${esc(tmin)}</span>${P.length > 1 ? `<span class="jump">${P.map((p, j) => `<a href="#" data-go="p${j + 1}">P${j + 1}</a>`).join('')}</span>` : ''}</div>${s.principles ? cp(s.principles, 'Session principles') : ''}${P.map(prog).join('')}${cp(s.tech.cp, s.tech.cpH || 'Key coaching points for the whole block')}</section>
   ${gm ? `<section class="block" id="game"><div class="bh"><h2>In goal</h2><span class="min">${esc(gmin)}</span></div><div class="prog"><div class="ph"><span class="pn">G</span><h3>${esc(gm.name)}</h3></div><div class="ptxt">${gm.setup ? `<p class="setup">${esc(gm.setup)}</p>` : ''}${steps(gm.seq)}${gm.reps ? `<p class="reps"><b>Reps</b> ${esc(gm.reps)}</p>` : ''}${gm.score ? `<p class="reps"><b>Scoring</b> ${esc(gm.score)}</p>` : ''}${cp(gm.cp)}</div>${withClip(dg(ov.g || gm.dg, gm.cap, 'g'), gm)}</div></section>` : `<section class="block" id="game"><div class="bh"><h2>In goal</h2></div><p class="wline">${esc(s.noGame || 'This plan has no separate in-goal block.')}</p></section>`}
   ${en ? `<section class="block" id="end"><div class="bh"><h2>End of session game</h2><span class="min">${esc(en.min || '5–10 min')}</span></div><div class="prog"><div class="ph"><span class="pn">E</span><h3>${esc(en.name)}</h3></div><div class="ptxt">${en.setup ? `<p class="setup">${esc(en.setup)}</p>` : ''}${steps(en.seq)}${en.reps ? `<p class="reps"><b>Reps</b> ${esc(en.reps)}</p>` : ''}${en.score ? `<p class="reps"><b>Scoring</b> ${esc(en.score)}</p>` : ''}${cp(en.cp)}</div>${(ov.e || en.dg) ? withClip(dg(ov.e || en.dg, en.cap, 'e'), en) : ''}</div></section>` : ''}
   <section class="block">${extras ? `<div class="grid4">${extras}</div>` : ''}
</section>
  </div>
  ${preview ? '' : `<div class="foot">${nav}</div><div class="printfoot">GK Technique · gktechnique.xyz${s.author ? ' · Designed by ' + esc(s.author) : ''}</div>`}</article>`;
}
function principles() {
  const P = G.principles;
  $('#view').innerHTML = `<div class="wrap page"><h1>Principles and language</h1><p>${esc(P.intro)}</p>
  ${P.sections.map(sec => `<div class="gl"><h2>${esc(sec.h)}</h2>${sec.p ? `<p style="margin:0 0 10px">${esc(sec.p)}</p>` : ''}<dl>${sec.items.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')}</dl></div>`).join('')}</div>`;
}
function key() {
  const K = [['K 0 2 GK', 'Goalkeeper working'], ['S 0 2 S1', 'Server (resting GK or coach)'], ['A 0 2 A', 'Attacker'], ['D 0 2 D', 'Defender'], ['C 0 2.3 o', 'Cone (colour marks a zone)'], ['O 0 2 y', 'Flat dot (footwork)'], ['P 0 2', 'Pole'], ['M 0 2.3', 'Mannequin'], ['H 0 2', 'Hurdle'], ['N 0 2.6', 'Mini goal'], ['B 0 2', 'Ball'], ['Q 0 2 A', 'Step marker (A, B, C or 1, 2, 3)']];
  const A = Object.keys(ARN).map(k => [`${k} -5 2 5 2`, ARN[k]]);
  const cell = (src, lab) => `<div class="krow"><div class="dg">${diagram('F;W 6;TOP 0;V 4;' + src, ++uidN).svg}</div><span>${esc(lab)}</span></div>`;
  $('#view').innerHTML = `<div class="wrap page"><h1>Diagram key</h1><p>Every diagram is top-down with the goal at the top, drawn to scale in yards. Letters on the arrows (A, B, C…) match the numbered steps beside each diagram, and a small key under every diagram lists the arrow types it uses.</p><div class="gl"><div class="twocol"><div><h2>People and equipment</h2>${K.map(([s, l]) => cell(s, l)).join('')}</div><div><h2>Arrows</h2>${A.map(([s, l]) => cell(s, l)).join('')}</div></div></div></div>`;
}
const findS = h => ALL().find(x => x.id === h) || (h.startsWith('up-') && (G.mine || []).find(x => x.id === h));
/* ---------- Accounts only ----------
   Every part of the site is for signed-in members. Signed out, the welcome screen is all there is; a shared link
   (say to a session) opens once the person signs in or creates an account, because the address is kept. */
const gated = !!document.querySelector('script[src="platform.js"]');
let authKnown = false, gateWait = null;
const signedIn = () => !gated || !!(window.GKAuth && window.GKAuth.user);
function showGate() {
  document.body.classList.add('locked');
  let g = $('#gate');
  if (!g) { g = document.createElement('section'); g.id = 'gate'; $('#view').before(g); }
  if (!authKnown) {
    g.innerHTML = '<div class="wrap gatein"><p class="gatewait">Checking your sign-in…</p></div>';
    if (!gateWait) gateWait = setTimeout(() => { if (!authKnown && !window.GKAuth) { const w = g.querySelector('.gatewait'); if (w) w.innerHTML = 'Sign-in couldn\'t load. Check your internet connection (or turn off an ad or tracker blocker for this site), then <a href="" onclick="location.reload();return false">reload the page</a>.'; } }, 9000);
    return;
  }
  const deep = (location.hash.slice(1) || 'home') !== 'home';
  g.innerHTML = `<div class="wrap gatein">
    <img src="logo.png" alt="" width="112" height="63" class="gatelogo">
    <h1>Goalkeeper training, all in one place</h1>
    <p class="gatelead">${deep ? 'Sign in or create an account to open this page.' : 'Create an account or sign in to use GK Technique.'}</p>
    <div class="rowf gatebtns"><button class="btn pri" id="gateup">Create an account</button><button class="btn ghost" id="gatein">Sign in</button></div>
    <ul class="gatef">
      <li><b>Session plans</b> by topic and level, with step-by-step diagrams you can watch in 3D</li>
      <li><b>Design a session</b> and publish it for other coaches</li>
      <li><b>Tactics board</b> for your own set-ups</li>
      <li><b>Match analysis</b>: upload game or training footage for coaches and players, analyzed by AI</li>
      <li><b>Player portal</b>: view session plans and take basic quizzes</li>
    </ul>
  </div>`;
  $('#gateup').onclick = () => window.GKSignUp ? GKSignUp() : window.GKSignIn && GKSignIn();
  $('#gatein').onclick = () => window.GKSignIn && GKSignIn();
}
function hideGate() { document.body.classList.remove('locked'); const g = $('#gate'); if (g) g.remove(); }
document.addEventListener('gk-auth', () => { const was = authKnown && signedIn(); authKnown = true; if (!signedIn()) showGate(); else if (!was) route(); });
function route(keep) {
  if (!signedIn()) { showGate(); return; }
  hideGate();
  const h = location.hash.slice(1) || 'home';
  const keeper = !!(window.GKRole && GKRole.get() === 'keeper');
  if (keeper && h === 'home') { location.replace('#portal'); return; }   // a goalkeeper's home page is their portal
  const s0 = findS(h);
  const oneH = h === 'one' || h.startsWith('one-topic-');
  if (oneH || (s0 && isOne(s0))) G.newFmt = 'one'; else if (h === 'home' || h === 'group' || h.startsWith('topic-') || s0) G.newFmt = '';
  const sec = h === 'principles' || h === 'key' || h === 'upload' || h === 'tactics' || h === 'account' || h === 'library' || h === 'favorites' || h === 'portal' ? h : h.startsWith('library-') ? 'library' : h === 'quizzes' || h.startsWith('quiz-') || h.startsWith('cquiz-') ? 'quizzes' : h === 'matches' || h.startsWith('match-') ? 'matches' : h === 'coaches' || h.startsWith('coach-') ? 'coaches' : oneH ? 'one' : h.startsWith('design') ? 'design' : s0 && isOne(s0) ? 'one' : h === 'home' ? 'home' : 'group';
  document.querySelectorAll('nav.views a').forEach(a => a.setAttribute('aria-current', a.getAttribute('href') === '#' + (keeper && sec === 'portal' ? 'home' : sec) ? 'page' : 'false'));
  const s = findS(h);
  if (window.GKRole && GKRole.get() === 'keeper' && (h === 'upload' || h === 'design' || h.startsWith('design-') || h.startsWith('edit-'))) {
    $('#view').innerHTML = `<div class="wrap page up"><h1>Design a session</h1><p>Designing and publishing sessions is for coach accounts. As a goalkeeper you can browse every session, save favorites, analyse your matches and take the quizzes.</p>
      <p class="rowf"><a class="btn pri" href="#portal">Go to my portal</a><a class="btn ghost" href="#group">Browse sessions</a></p><p class="small">Are you a coach? Change your account type in <a href="#account">Settings</a>.</p></div>`;
    if (!keep) scrollTo(0, 0); return;
  }
  if (s) session(s);
  else if ((h === 'library' || h.startsWith('library-')) && G.views && G.views.library) G.views.library(h.slice(8) || undefined);
  else if (h === 'account' && G.views && G.views.account) G.views.account();
  else if (h === 'favorites' && G.views && G.views.favorites) G.views.favorites();
  else if (h === 'portal' && G.views && G.views.portal) G.views.portal();
  else if ((h === 'quizzes' || h.startsWith('quiz-') || h.startsWith('cquiz-')) && G.views && G.views.quizzes) G.views.quizzes(h);
  else if ((h === 'matches' || h.startsWith('match-')) && G.views && G.views.matches) G.views.matches(h);
  else if ((h === 'coaches' || h.startsWith('coach-')) && G.views && G.views.coaches) G.views.coaches(h); else if (h === 'principles') principles(); else if (h === 'key') key();
  else if (h === 'upload') { location.replace('#design'); return; }
  else if (h.startsWith('edit-') && G.views && G.views.upload) G.views.upload(h.startsWith('edit-') ? h.slice(5) : null);
  else if (h === 'tactics' && G.views && G.views.tactics) G.views.tactics();
  else if ((h === 'design' || h.startsWith('design-')) && G.views && G.views.design) G.views.design(h.slice(7).replace(/^-/, ''));
  else if (h.startsWith('up-')) $('#view').innerHTML = `<div class="wrap page"><h1>Loading coach upload…</h1><p>If this doesn't appear in a few seconds, it may have been removed. <a href="#group">Back to all sessions</a></p></div>`;
  else if (oneH) { curTopic = h.startsWith('one-topic-') && G.topics.some(t => t.id === h.slice(10)) ? h.slice(10) : null; home('one'); }
  else if (h === 'home' || !(h === 'group' || h.startsWith('topic-'))) landing();
  else { curTopic = h.startsWith('topic-') && G.topics.some(t => t.id === h.slice(6)) ? h.slice(6) : null; home('group'); }
  if (!keep) scrollTo(0, 0);
}
addEventListener('hashchange', route);
window.GKapp = {card, esc, diagram, dgBox, ARN, sheetHTML, bindSheet, route, rerender: () => { const y = scrollY; route(true); scrollTo(0, y); }, topic, ALL, refresh: () => { if (!signedIn()) return; const h = location.hash.slice(1) || 'home'; if (h === 'home') landing(); else if (h === 'group' || h === 'one' || h.includes('topic-')) matrix(); else if (h.startsWith('up-')) route(); }};
route();
}

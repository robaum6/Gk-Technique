(() => {
/* Tactics board: a full-pitch sandbox. Drag players and the ball, draw lines, save boards privately. */
const G = window.GK, A = window.GKapp, esc = A.esc;
const $ = s => document.querySelector(s);
const S = () => window.GKStore;
const E = () => window.GKEditor;
const LOCAL = 'gkBoards', CUR = 'gkBoardCur2';

const FORMATIONS = {
  '11v11': {'4-4-2': [4, 4, 2], '4-3-3': [4, 3, 3], '4-2-3-1': [4, 2, 3, 1], '3-5-2': [3, 5, 2]},
  '9v9': {'3-2-3': [3, 2, 3], '3-3-2': [3, 3, 2], '2-3-3': [2, 3, 3]},
  '7v7': {'2-3-1': [2, 3, 1], '3-2-1': [3, 2, 1], '2-1-2-1': [2, 1, 2, 1]}
};
const MODES = {move: 'Move pieces', pen: 'Pen', p: 'Draw pass', r: 'Draw run', d: 'Draw dribble', s: 'Draw shot', erase: 'Erase'};
const r1 = v => Math.round(v * 2) / 2;
const rid = () => Math.random().toString(36).slice(2, 10);
const clip = (v, n) => String(v || '').slice(0, n);
const VIEW = ';W 35;V 104;TOP -4';
const encInk = ink => ink.map(st => st.map(([x, y]) => r1(x) + ',' + r1(y)).join(' ')).join('|').slice(0, 60000);
const decInk = str => typeof str !== 'string' || !str ? [] : str.split('|').slice(0, 200).map(st => st.split(' ').slice(0, 600).map(p => p.split(',').map(Number)).filter(p => p.length === 2 && p.every(isFinite))).filter(st => st.length > 1);

function team(lines, blue) {
  const out = [{k: 'K', x: 0, y: blue ? 3 : 97, a: 'GK'}];
  let num = 2;
  lines.forEach((n, li) => {
    const y = lines.length === 1 ? 28 : 14 + li * (26 / (lines.length - 1));
    const span = n === 1 ? 0 : Math.min(48, 14 * (n - 1));
    for (let i = 0; i < n; i++) {
      const x = n === 1 ? 0 : -span / 2 + i * (span / (n - 1));
      out.push(blue ? {k: 'S', x: r1(x), y: r1(y), a: String(num)} : {k: 'A', x: r1(-x), y: r1(100 - y), a: String(num)});
      num++;
    }
  });
  return out;
}
const fresh = () => ({items: [{k: 'G', x: 0, y: 0, a: ''}], arrows: [], field: true, full: true, view: null});

const T = {flip: false, ink: [], fmt: '11v11', f1: '4-4-2', f2: '4-4-2', mode: 'move', m: null, id: null, name: '', dirty: false, undo: [], boards: [], sub: false, drag: null, menu: false, msg: ''};
function loadCur() {
  try { const c = JSON.parse(localStorage.getItem(CUR) || 'null'); if (c && c.dg) { T.m = E().parse(c.dg); T.m.full = true; T.ink = decInk(c.ink); T.flip = !!c.flip; T.id = c.id || null; T.name = c.name || ''; return; } } catch (e) {}
  T.m = fresh();
}
function keepCur() { try { localStorage.setItem(CUR, JSON.stringify({dg: src(), ink: encInk(T.ink), flip: T.flip, id: T.id, name: T.name})); } catch (e) {} }
function setTeams() {
  const F = FORMATIONS[T.fmt];
  T.m = fresh();
  T.m.items.push(...team(F[T.f1], true), ...team(F[T.f2], false), {k: 'B', x: 0, y: 50, a: ''});
}
const src = () => { const m = Object.assign({}, T.m, {full: true, view: null}); return E().serialize(m, false); };
const push = () => { T.undo.push(JSON.stringify({m: T.m, ink: T.ink})); if (T.undo.length > 60) T.undo.shift(); T.dirty = true; };

/* ---------- storage ---------- */
const store = () => { const st = S(); return st && st.db && st.me ? st : null; };
const col = () => store().db.collection('data/users/' + store().me + '/lists/boards');
function localBoards() { try { return JSON.parse(localStorage.getItem(LOCAL) || '[]'); } catch (e) { return []; } }
function saveLocal(l) { try { localStorage.setItem(LOCAL, JSON.stringify(l.slice(0, 40))); } catch (e) {} }
function subscribe() {
  if (T.sub || !store()) return;
  T.sub = true;
  col().onSnapshot(sn => {
    T.boards = sn.docs.map(d => { const v = d.data() || {}; return {id: d.id, name: clip(v.name, 80), dg: S().dgs(v.dg), ink: typeof v.ink === 'string' ? v.ink.slice(0, 60000) : '', flip: !!v.flip, at: +v.at || 0}; }).sort((a, b) => b.at - a.at);
    if (T.menu) menu();
  }, () => {});
}
const boards = () => store() && !T.localOnly ? T.boards : localBoards();
async function put(b) {
  b.at = Date.now();
  if (store() && !T.localOnly) try { await col().doc(b.id).set({name: clip(b.name, 80), dg: S().dgs(b.dg), ink: b.ink || '', flip: !!b.flip, at: b.at}); return; } catch (e) { T.localOnly = true; }
  { const l = localBoards().filter(x => x.id !== b.id); l.unshift(b); saveLocal(l); }
}
async function del(id) {
  if (store()) await col().doc(id).delete();
  else saveLocal(localBoards().filter(x => x.id !== id));
}

/* ---------- drawing ---------- */
function overlay({X, Y, z}) {
  let o = '<g>';
  T.ink.forEach((st, i) => { const d = 'M' + st.map(([x, y]) => X(x) + ' ' + Y(y)).join('L'); o += `<path d="${d}" fill="none" stroke="#0b1320" stroke-opacity=".45" stroke-width="${4.6 * z}" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="#ffe14d" stroke-width="${2.4 * z}" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="transparent" stroke-width="${16 * z}" data-k="${i}" style="pointer-events:${T.mode === 'erase' ? 'stroke' : 'none'}"/>`; });
  T.m.arrows.forEach((a, i) => { o += `<line x1="${X(a.x1)}" y1="${Y(a.y1)}" x2="${X(a.x2)}" y2="${Y(a.y2)}" stroke="transparent" stroke-width="${16 * z}" data-a="${i}" style="pointer-events:stroke"/>`; });
  T.m.items.forEach((it, i) => { if (it.k === 'G') return; o += `<circle cx="${X(it.x)}" cy="${Y(it.y)}" r="${(it.k === 'B' ? 5.5 : 9.8) * z}" fill="transparent" data-i="${i}" style="cursor:${T.mode === 'erase' ? 'not-allowed' : 'grab'}"/>`; });
  if (T.drag && T.drag.kind === 'item' && T.drag.out) o += `<text x="0" y="${Y(50)}" text-anchor="middle" font-size="${16 * z}" font-weight="700" fill="#fff" stroke="#b91c1c" stroke-width="${4 * z}" paint-order="stroke">Drop here to remove</text>`;
  return o + '</g>';
}
function draw() {
  document.querySelectorAll('.tbside [data-add]').forEach(b => {
    b.onpointerdown = e => {
      if (e.button > 0) return;
      e.preventDefault();
      const k = b.dataset.add, sx = e.clientX, sy = e.clientY;
      let ghost = null, moved = false;
      b.setPointerCapture(e.pointerId);
      b.onpointermove = ev => {
        if (!moved && Math.abs(ev.clientX - sx) + Math.abs(ev.clientY - sy) < 6) return;
        moved = true;
        if (!ghost) { ghost = document.createElement('div'); ghost.className = 'tbghost'; ghost.innerHTML = b.querySelector('i').outerHTML; document.body.appendChild(ghost); }
        ghost.style.left = ev.clientX + 'px'; ghost.style.top = ev.clientY + 'px';
      };
      const end = ev => {
        b.onpointermove = b.onpointerup = b.onpointercancel = null;
        if (ghost) ghost.remove();
        if (!moved) { add(k); return; }
        if (ev.type === 'pointercancel') return;
        const svg = $('#tbpic svg'), r = svg && svg.getBoundingClientRect();
        if (!r || ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) return;
        const q = pt(ev); if (offPitch(q)) return;
        add(k, {x: r1(q.x), y: r1(q.y)});
      };
      b.onpointerup = end; b.onpointercancel = end;
    };
  });
  const pic = $('#tbpic'); if (!pic) return;
  pic.innerHTML = A.diagram(src() + VIEW, 'tbs', {overlay, triA: T.flip ? 'down' : true}).svg;
  const u = $('#tbundo'); if (u) u.disabled = !T.undo.length;
  const md = $('#tbmode'); if (md) md.textContent = MODES[T.mode];
  const pb = $('#tbpen'); if (pb) pb.setAttribute('aria-pressed', T.mode === 'pen');
  pic.classList.toggle('pen', T.mode === 'pen');
}
function pt(e) {
  const svg = $('#tbpic svg'), p = svg.createSVGPoint();
  p.x = e.clientX; p.y = e.clientY;
  const q = p.matrixTransform(svg.getScreenCTM().inverse());
  return {x: q.x / 10, y: q.y / 10};
}
const offPitch = p => Math.abs(p.x) > 34 || p.y < -2.5 || p.y > 102.5;
const pieceNear = (x, y) => T.m.items.find(it => 'KSAD'.includes(it.k) && Math.hypot(it.x - x, it.y - y) < 1.8);

function down(e) {
  if (e.button > 0) return;
  closeMenu();
  const p = pt(e), t = e.target, hi = t.dataset && t.dataset.i, ha = t.dataset && t.dataset.a;
  const hk = t.dataset && t.dataset.k;
  if (T.mode === 'pen') {
    push(); T.ink.push([[p.x, p.y]]); T.drag = {kind: 'ink'};
    e.currentTarget.setPointerCapture(e.pointerId); draw(); return;
  }
  if (T.mode === 'erase') {
    if (hk != null) { push(); T.ink.splice(+hk, 1); }
    else if (hi != null) { push(); T.m.items.splice(+hi, 1); }
    else if (ha != null) { push(); T.m.arrows.splice(+ha, 1); }
    draw(); keepCur(); return;
  }
  if (hi != null) {
    push();
    const it = T.m.items[+hi];
    T.drag = {kind: 'item', i: +hi, ox: p.x - it.x, oy: p.y - it.y, moved: false, out: false};
  } else if (T.mode !== 'move') {
    const pl = pieceNear(p.x, p.y), q = pl ? {x: pl.x, y: pl.y} : {x: r1(p.x), y: r1(p.y)};
    push();
    T.m.arrows.push({k: T.mode, x1: q.x, y1: q.y, x2: q.x, y2: q.y, lab: '', bend: null});
    T.drag = {kind: 'arrow', i: T.m.arrows.length - 1};
  } else return;
  e.currentTarget.setPointerCapture(e.pointerId);
  draw();
}
function move(e) {
  const d = T.drag; if (!d) return;
  const p = pt(e);
  if (d.kind === 'ink') { const st = T.ink[T.ink.length - 1], l = st[st.length - 1]; if (Math.hypot(p.x - l[0], p.y - l[1]) >= 0.35) { st.push([Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10]); draw(); } return; }
  if (d.kind === 'item') {
    const it = T.m.items[d.i], nx = r1(p.x - d.ox), ny = r1(p.y - d.oy), dx = nx - it.x, dy = ny - it.y;
    d.out = offPitch(p);
    if (!dx && !dy) { draw(); return; }
    d.moved = true;
    if ('KSAD'.includes(it.k)) for (const a of T.m.arrows) {
      if (Math.hypot(a.x1 - it.x, a.y1 - it.y) < 0.3) { a.x1 += dx; a.y1 += dy; }
      if (Math.hypot(a.x2 - it.x, a.y2 - it.y) < 0.3) { a.x2 += dx; a.y2 += dy; }
    }
    it.x = nx; it.y = ny;
  } else {
    const a = T.m.arrows[d.i], pl = pieceNear(p.x, p.y), q = pl ? {x: pl.x, y: pl.y} : {x: r1(p.x), y: r1(p.y)};
    a.x2 = q.x; a.y2 = q.y;
  }
  draw();
}
function up() {
  const d = T.drag; if (!d) return;
  T.drag = null;
  if (d.kind === 'ink') { const st = T.ink[T.ink.length - 1]; if (!st || st.length < 2) { T.ink.pop(); T.undo.pop(); } draw(); keepCur(); return; }
  if (d.kind === 'item') {
    if (d.out) T.m.items.splice(d.i, 1);
    else if (!d.moved) T.undo.pop();
  } else {
    const a = T.m.arrows[d.i];
    if (!a || Math.hypot(a.x2 - a.x1, a.y2 - a.y1) < 1) { T.m.arrows.splice(d.i, 1); T.undo.pop(); }
  }
  draw(); keepCur();
}

/* ---------- menu ---------- */
function nextNum(k) { const used = new Set(T.m.items.filter(x => x.k === k).map(x => x.a)); for (let i = 1; i < 40; i++) if (!used.has(String(i))) return String(i); return ''; }
function add(k, at) {
  push();
  const n = T.m.items.filter(x => x.k === k).length;
  const spot = {S: {x: -30, y: 6 + n * 3}, A: {x: 30, y: 6 + n * 3}, K: {x: -30, y: 94}, B: {x: 0, y: 50}, C: {x: 0, y: 46}, P: {x: 0, y: 44}, M: {x: 0, y: 42}, N: {x: 0, y: 40}}[k] || {x: 0, y: 50};
  if (at) { spot.x = at.x; spot.y = at.y; }
  const it = {k, x: spot.x, y: Math.min(spot.y, 98), a: k === 'S' || k === 'A' ? nextNum(k) : k === 'K' ? 'GK' : k === 'C' ? 'o' : k === 'N' ? '0' : ''};
  T.m.items.push(it);
  closeMenu(); draw(); keepCur();
  if (!at) status(k === 'B' ? 'Ball added on the centre spot. Drag it where you want.' : 'Added at the side of the pitch. Drag it into place.');
}
function status(t, bad) { const el = $('#tbst'); if (el) { el.textContent = t; el.classList.toggle('bad', !!bad); } }
function closeMenu() { if (T.menu) { T.menu = false; const p = $('#tbpanel'); if (p) p.hidden = true; const b = $('#tbmenub'); if (b) b.setAttribute('aria-expanded', 'false'); } }
function menu() {
  const p = $('#tbpanel'); if (!p) return;
  const F = FORMATIONS[T.fmt], forms = Object.keys(F);
  if (!F[T.f1]) T.f1 = forms[0];
  if (!F[T.f2]) T.f2 = forms[0];
  const sel = (id, val, opts) => `<select id="${id}">${opts.map(o => `<option ${o === val ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
  const bl = boards();
  p.innerHTML = `
   <div class="tbsec"><h3>Mode</h3><div class="tbmodes">${Object.entries(MODES).map(([k, n]) => `<button data-mode="${k}" aria-pressed="${T.mode === k}">${n}</button>`).join('')}</div></div>
   <div class="tbsec"><h3>Formations · ${esc(T.fmt)}</h3><div class="ugrid tbgrid2"><label>Blue${sel('tbf1', T.f1, forms)}</label><label>Red${sel('tbf2', T.f2, forms)}</label></div>
    <p class="small">Changing a formation resets that team's positions. Use Start 11v11 / 9v9 / 7v7 to change the format.</p>
    <div class="row"><button class="btn ghost" id="tbclearl">Clear lines</button></div></div>
   <div class="tbsec"><h3>Save</h3><div class="row"><input id="tbnm" class="tbname" value="${esc(T.name)}" placeholder="Board name" maxlength="80" aria-label="Board name"><button class="btn pri" id="tbsave">${T.id ? 'Save changes' : 'Save board'}</button>${T.id ? '<button class="btn ghost" id="tbsaveas">Save as new</button>' : ''}</div>
    ${!store() ? '<p class="small">Not signed in: boards are saved in this browser only.</p>' : ''}</div>
   <div class="tbsec"><h3>My boards</h3>${bl.length ? `<ul class="tblist2">${bl.map(b => `<li><button class="tbload" data-load="${esc(b.id)}"><span class="dg">${A.diagram((b.dg || 'FULL;G') + VIEW, 'tbm' + b.id, {triA: b.flip ? 'down' : true}).svg}</span><span><b>${esc(b.name || 'Untitled board')}</b><small>${b.at ? esc(new Date(b.at).toLocaleDateString()) : ''}</small></span></button><button class="btn ghost danger sm" data-del="${esc(b.id)}">Delete</button></li>`).join('')}</ul>` : '<p class="small">No saved boards yet.</p>'}</div>`;
  p.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { T.mode = b.dataset.mode; closeMenu(); draw(); status(T.mode === 'move' ? 'Drag players and the ball.' : T.mode === 'erase' ? 'Tap a piece or line to remove it.' : 'Drag on the pitch to draw. Start on a player to attach the line.'); });
  const reform = blue => {
    push();
    const keep = T.m.items.filter(it => blue ? !(it.k === 'S' || (it.k === 'K' && it.y < 50)) : !(it.k === 'A' || (it.k === 'K' && it.y >= 50)));
    T.m.items = keep.concat(team(FORMATIONS[T.fmt][blue ? T.f1 : T.f2], blue));
    draw(); keepCur(); status((blue ? 'Blue' : 'Red') + ' set to ' + (blue ? T.f1 : T.f2) + '.');
  };
  $('#tbf1').onchange = e => { T.f1 = e.target.value; reform(true); };
  $('#tbf2').onchange = e => { T.f2 = e.target.value; reform(false); };
  $('#tbclearl').onclick = () => { push(); T.m.arrows = []; T.ink = []; closeMenu(); draw(); keepCur(); };
  $('#tbnm').oninput = e => { T.name = e.target.value.slice(0, 80); keepCur(); };
  const save = async asNew => {
    if (asNew || !T.id) T.id = rid();
    try { await put({id: T.id, name: T.name.trim(), dg: src(), ink: encInk(T.ink), flip: T.flip}); T.dirty = false; keepCur(); status('Board saved.'); closeMenu(); }
    catch (e) { status('Could not save: ' + (S() ? S().errText(e) : e.message), true); }
  };
  $('#tbsave').onclick = () => save(false);
  const sa = $('#tbsaveas'); if (sa) sa.onclick = () => save(true);
  p.querySelectorAll('[data-load]').forEach(b => b.onclick = () => {
    const x = boards().find(y => y.id === b.dataset.load); if (!x) return;
    push(); T.m = E().parse(x.dg || 'FULL;G'); T.m.full = true; T.ink = decInk(x.ink); T.flip = !!x.flip; T.id = x.id; T.name = x.name; closeMenu(); draw(); keepCur(); status('Loaded "' + (x.name || 'Untitled board') + '".');
  });
  p.querySelectorAll('[data-del]').forEach(b => b.onclick = async e => {
    e.stopPropagation();
    if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again'; return; }
    try { await del(b.dataset.del); if (T.id === b.dataset.del) T.id = null; menu(); } catch (er) { status('Could not delete.', true); }
  });
}

/* Fire on a clean tap (pointerdown + pointerup on the same button) as well as on click, once. */
function press(el, fn) {
  if (!el) return;
  let sx = 0, sy = 0, armed = false, last = 0;
  el.addEventListener('pointerdown', e => { armed = true; sx = e.clientX; sy = e.clientY; });
  el.addEventListener('pointerup', e => { if (armed && Math.abs(e.clientX - sx) + Math.abs(e.clientY - sy) < 12) { last = Date.now(); fn(e); } armed = false; });
  el.addEventListener('pointercancel', () => { armed = false; });
  el.addEventListener('click', e => { if (Date.now() - last > 600) fn(e); });
}
function render() {
  const v = $('#view'); if (!v) return;
  if (!E()) { setTimeout(render, 200); return; }
  const st = S();
  if (st && st.ready) subscribe(); else setTimeout(() => { if ((location.hash.slice(1) || '') === 'tactics') { subscribe(); if (T.menu) menu(); } }, 800);
  if (!T.m) loadCur();
  v.innerHTML = `<div class="tbwrap up">
   <div class="tbbar">
    <div class="tbmenu"><button class="btn pri" id="tbmenub" aria-expanded="false" aria-controls="tbpanel">☰ Menu ▾</button><div class="tbpanel" id="tbpanel" hidden></div></div>
    <span class="tbmodelab">Mode: <b id="tbmode">${MODES[T.mode]}</b></span>
    <button class="btn" data-start="11v11">Start 11v11</button><button class="btn" data-start="9v9">Start 9v9</button><button class="btn" data-start="7v7">Start 7v7</button>
    <button class="btn ghost" id="tbundo">Undo</button><button class="btn ghost danger" id="tbblank">Empty pitch</button>
    <span class="status" id="tbst" role="status"></span>
   </div>
   <div class="tbmain">
    <aside class="tbside" aria-label="Add to the pitch">${[['S', 'Blue player'], ['A', 'Red player'], ['K', 'Goalkeeper'], ['B', 'Ball']].map(([k, n]) => { const btn = `<button data-add="${k}" title="Drag onto the pitch, or tap to add"><i class="ic ${k === 'A' ? 'ic-tri' : 'ic-' + k}"${k === 'A' && T.flip ? ' style="transform:rotate(180deg)"' : ''}></i><span>${n}</span></button>`; return k === 'A' ? `<div class="tbrow">${btn}<button id="tbflip" class="tbflip" aria-pressed="${T.flip}" aria-label="Flip the red triangles" title="Flip red triangles"><svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 2.5h11L12 9z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M2.5 12h2.6M7.8 12h2.6M13.6 12h2.6M18.9 12h2.6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M6.5 21.5h11L12 15z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg></button></div>` : btn; }).join('')}<button id="tbpen" class="tbpen" aria-pressed="${T.mode === 'pen'}" title="Draw freehand lines"><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 14l1-4 8-8 3 3-8 8z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M9.5 3.5l3 3" stroke="currentColor" stroke-width="1.6"/></svg><span>Pen</span></button><p class="small">Drag players onto the pitch, or off to remove. Pen: drag to draw.</p></aside>
    <div class="tbpitch" id="tbpic"></div>
   </div>
  </div>`;
  $('#tbmenub').onclick = e => { e.stopPropagation(); T.menu = !T.menu; const p = $('#tbpanel'); p.hidden = !T.menu; e.currentTarget.setAttribute('aria-expanded', T.menu); if (T.menu) menu(); };
  document.querySelectorAll('[data-start]').forEach(b => press(b, () => { push(); T.fmt = b.dataset.start; T.f1 = T.f2 = Object.keys(FORMATIONS[T.fmt])[0]; setTeams(); T.mode = 'move'; draw(); keepCur(); status(`Two ${T.fmt} teams placed (${T.f1}). Change formations in the menu.`); }));
  const eb = $('#tbblank'); let ebT = null;
  press(eb, () => {
    if (eb.dataset.sure !== '1') { eb.dataset.sure = '1'; eb.textContent = 'Tap again to clear'; clearTimeout(ebT); ebT = setTimeout(() => { eb.dataset.sure = ''; eb.textContent = 'Empty pitch'; }, 3500); return; }
    clearTimeout(ebT); eb.dataset.sure = ''; eb.textContent = 'Empty pitch';
    push(); T.m = fresh(); T.ink = []; T.id = null; T.name = ''; draw(); keepCur(); status('Pitch cleared. Undo brings it back.');
  });
  press($('#tbundo'), () => { if (!T.undo.length) return; const u = JSON.parse(T.undo.pop()); T.m = u.m; T.ink = u.ink || []; draw(); keepCur(); });
  press($('#tbflip'), () => { T.flip = !T.flip; $('#tbflip').setAttribute('aria-pressed', T.flip); const ri = $('.tbside [data-add=A] i'); if (ri) ri.style.transform = T.flip ? 'rotate(180deg)' : ''; draw(); keepCur(); });
  press($('#tbpen'), () => { T.mode = T.mode === 'pen' ? 'move' : 'pen'; draw(); status(T.mode === 'pen' ? 'Pen on: drag on the pitch to draw. Tap Pen again to move pieces.' : 'Pen off: drag players and the ball.'); });
  const pic = $('#tbpic');
  pic.addEventListener('pointerdown', down);
  pic.addEventListener('pointermove', move);
  pic.addEventListener('pointerup', up);
  pic.addEventListener('pointercancel', up);
  draw();
}
document.addEventListener('pointerdown', e => { if (T.menu && !e.target.closest('.tbmenu')) closeMenu(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenu(); });
G.views = G.views || {};
G.views.tactics = render;
if ((location.hash.slice(1) || '') === 'tactics') setTimeout(() => A.route(), 0);
})();

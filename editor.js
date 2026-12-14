{
/* Visual diagram editor. GKEditor.open(dg, {onSave(dg), onReset?, title}) */
const A = window.GKapp, esc = A.esc;
const PLAYERS = {K: 'Goalkeeper', S: 'Server', A: 'Attacker', D: 'Defender'};
const EQUIP = {C: 'Cone', O: 'Flat dot', P: 'Pole', M: 'Mannequin', H: 'Hurdle', N: 'Mini goal', G: 'Big goal', B: 'Ball', T: 'Text'};
const LINES = {p: 'Pass / roll', s: 'Shot', h: 'Bubble shot', r: 'Player run', g: 'GK move', d: 'Dribble'};
const COLORS = {r: '#ef4444', y: '#ffd23f', b: '#3b82f6', o: '#fb923c', w: '#ffffff'};
const LABELS = ['', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', '1', '2', '3', '4'];
const r1 = v => Math.round(v * 10) / 10;
const SEQ = {L: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'], D: ['1', '2', '3', '4', '5', '6'], N: Array.from({length: 12}, (_, i) => 'S' + (i + 1))};
const nextIn = t => { const v = t.slice(2), list = t[0] === 'N' || t[0] === 'R' ? SEQ.N : /\d/.test(v) ? SEQ.D : SEQ.L, i = list.indexOf(v); return t.slice(0, 2) + list[Math.min(i + 1, list.length - 1)]; };

/* ---- parse / serialize the diagram language ---- */
const isTok = x => /^\.[a-z]/i.test(x);   // pitch view tokens on a player: .pose and .f<facing>
function parse(src) {
  const m = {items: [], arrows: [], field: true, full: false, view: null, pv: null};
  for (const l of String(src || '').split(/[;\n]/).map(x => x.trim()).filter(Boolean)) {
    const t0 = l.split(/\s+/), who = (t0.find(x => x[0] === '@') || '').slice(1), toks = t0.filter(isTok).map(x => x.slice(1).toLowerCase()), t = t0.filter(x => x[0] !== '@' && !isTok(x)), k = t[0], n = t.slice(1).map(Number);
    if (k === 'PV') m.pv = {kit: /^[a-z]$/.test(t[1] || '') ? t[1] : 'y'};
    else if (k === 'F') m.field = false;
    else if (k === 'FULL') m.full = true;
    else if (k === 'W' || k === 'V' || k === 'TOP' || k === 'CX') { m.view = m.view || {}; m.view[k] = n[0]; }
    else if ('psrgdh'.includes(k) && k.length === 1 && t.length >= 5) {
      const lab = t[5] && isNaN(n[4]) ? t[5].replace(/^#/, '') : '';
      const bend = t[5] && isNaN(n[4]) ? (t[6] !== undefined ? +t[6] : null) : (t[5] !== undefined ? n[4] : null);
      m.arrows.push({k, x1: n[0], y1: n[1], x2: n[2], y2: n[3], lab, bend, who});
    } else if (k === 'T') m.items.push({k, x: n[0] || 0, y: n[1] || 0, text: t.slice(3).join(' ')});
    else if (k === 'L' || k === 'Z') m.items.push({k, x: n[0], y: n[1], x2: n[2], y2: n[3]});
    else if ('GKSADCOPMNHBQ'.includes(k) && k.length === 1) { const it = {k, x: n[0] || 0, y: n[1] || 0, a: t[3] || ''}; if ('KSAD'.includes(k)) for (const v of toks) { if (/^f[galr]$/.test(v)) it.face = v[1]; else if (/^[a-z]{1,6}$/.test(v)) it.pose = v; } m.items.push(it); }
  }
  return m;
}
function serialize(m, keepView) {
  const out = [];
  if (!m.field) out.push('F');
  if (m.full) out.push('FULL');
  if (m.pv) out.push('PV' + (m.pv.kit && m.pv.kit !== 'y' ? ' ' + m.pv.kit : ''));
  if (keepView && m.view) for (const k of ['W', 'V', 'TOP', 'CX']) if (m.view[k] != null) out.push(k + ' ' + r1(m.view[k]));
  for (const it of m.items) {
    if (it.k === 'T') out.push(`T ${r1(it.x)} ${r1(it.y)} ${it.text.replace(/[^A-Za-z0-9 .\-]/g, '').slice(0, 30) || 'Text'}`);
    else if (it.k === 'L' || it.k === 'Z') out.push(`${it.k} ${r1(it.x)} ${r1(it.y)} ${r1(it.x2)} ${r1(it.y2)}`);
    else if (it.k === 'G' && !it.x && !it.y && !+it.a) out.push('G');
    else out.push(`${it.k} ${r1(it.x)} ${r1(it.y)}${it.a !== '' && it.a != null ? ' ' + String(it.a).replace(/[^A-Za-z0-9.\-]/g, '').slice(0, 4) : ''}${it.pose ? ' .' + it.pose : ''}${it.face ? ' .f' + it.face : ''}`);
  }
  for (const a of m.arrows) {
    let s = `${a.k} ${r1(a.x1)} ${r1(a.y1)} ${r1(a.x2)} ${r1(a.y2)}`;
    if (a.lab) s += ' ' + (/^\d$/.test(a.lab) ? '#' + a.lab : a.lab);
    if (a.bend != null) s += ' ' + r1(a.bend);
    if (a.who) s += ' @' + String(a.who).replace(/[^A-Za-z0-9.\-]/g, '').slice(0, 4);
    out.push(s);
  }
  return out.join(';');
}

/* ---- editor ---- */
let ed = null;
const VS = () => `;W ${r1(ed.view.W)};V ${r1(ed.view.V)};TOP ${r1(ed.view.TOP)};CX ${r1(ed.view.CX || 0)}`;
function fitView(m) {
  if (m.full) return {W: 35, V: 104, TOP: -4, CX: 0};
  const v0 = A.diagram(serialize(Object.assign({}, m, {view: null}), false) || 'G', 'edfit').view, pad = 4;
  return {W: Math.min(30, Math.max(20, v0.W + pad)), V: Math.max(20, v0.V + pad), TOP: Math.min(v0.top, -4), CX: 0};
}
function zoom(f) {
  const v = ed.view, cy = (v.TOP + v.V) / 2, H = (v.V - v.TOP) * f, W = Math.max(8, Math.min(ed.m.full ? 40 : 34, v.W * f)), k = W / v.W;
  const H2 = (v.V - v.TOP) * k;
  ed.view = {W, TOP: cy - H2 / 2, V: cy + H2 / 2, CX: v.CX || 0};
  ed.viewSet = 'zoom'; draw();
}
function open(src, opts) {
  const orig = parse(src);
  const hadView = !!orig.view;
  const v0 = A.diagram(src || 'G', 'edfit').view;
  const pad = 4;
  const m = JSON.parse(JSON.stringify(orig));
  const view = orig.view && orig.view.W ? {W: orig.view.W, V: orig.view.V != null ? orig.view.V : v0.V, TOP: orig.view.TOP != null ? orig.view.TOP : v0.top, CX: orig.view.CX || 0} : fitView(m);
  ed = {m, opts, hadView, viewSet: null, view, sel: null, tool: 'select', pend: null, undo: [], redo: [], drag: null, dirty: false};
  const box = document.createElement('div');
  box.className = 'edm'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Edit diagram');
  box.innerHTML = `<div class="edpanel">
   <div class="edtop"><h2>${esc(opts.title || 'Edit diagram')}</h2>
    <div class="edact"><button class="btn ghost" id="edundo" title="Undo (Ctrl+Z)">Undo</button><button class="btn ghost" id="edredo" title="Redo">Redo</button>${opts.onReset ? '<button class="btn ghost" id="edreset">Reset to original</button>' : ''}<button class="btn ghost" id="edcancel">Cancel</button><button class="btn pri" id="edsave">Save diagram</button></div></div>
   <div class="edcats" role="tablist" aria-label="Tool groups"><button role="tab" data-cat="move" aria-selected="false">Move</button><button role="tab" data-cat="players" aria-selected="true">Players</button><button role="tab" data-cat="equip" aria-selected="false">Equipment</button><button role="tab" data-cat="lines" aria-selected="false">Lines</button><button role="tab" data-cat="steps" aria-selected="false">Step labels</button><button role="tab" data-cat="servers" aria-selected="false">Servers</button><button role="tab" data-cat="pitch" aria-selected="false">Pitch</button>${window.GKPitch ? '<button role="tab" data-cat="pv3" aria-selected="false">3D pitch view</button>' : ''}</div>
   <div class="edtools" role="toolbar" aria-label="Add to the diagram" data-cat="players">
    <div data-g="move" class="tg"><span>Move</span><button data-tool="select" class="on">Select / move</button></div>
    <div data-g="players" class="tg"><span>Players</span>${Object.entries(PLAYERS).map(([k, n]) => `<button data-tool="${k}"><i class="ic ic-${k}"></i>${n}</button>`).join('')}</div>
    <div data-g="equip" class="tg"><span>Equipment</span>${Object.entries(EQUIP).map(([k, n]) => `<button data-tool="${k}"><i class="ic ic-${k}"></i>${n}</button>`).join('')}</div>
    <div data-g="lines" class="tg"><span>Lines</span>${Object.entries(LINES).map(([k, n]) => `<button data-tool="${k}"><i class="ln ln-${k}"></i>${n}</button>`).join('')}</div>
    <div data-g="steps" class="tg tgl2"><span>Step labels</span>${['A','B','C','D','E','F','G','H'].map(l => `<button data-tool="L:${l}" class="chipl" aria-label="Step label ${l}">${l}</button>`).join('')}<i class="sep"></i>${['1','2','3','4','5','6'].map(l => `<button data-tool="L:${l}" class="chipl" aria-label="Step number ${l}">${l}</button>`).join('')}</div>
    <div data-g="servers" class="tg tgl2"><span>Server numbers</span><span class="scol"><span class="srow">${[1,2,3,4,5,6,7,8,9,10,11,12].map(n => `<button data-tool="N:S${n}" class="chips${n > 6 ? ' xs' : ''}" aria-label="Blue server S${n}">S${n}</button>`).join('')}</span><span class="srow">${[1,2,3,4,5,6,7,8,9,10,11,12].map(n => `<button data-tool="R:S${n}" class="chips red${n > 6 ? ' xs' : ''}" aria-label="Red server S${n}">S${n}</button>`).join('')}</span><button type="button" class="smore" id="edsmore" aria-expanded="false">+ More servers (S7–S12)</button></span></div>
    <div data-g="pitch" class="tg"><span>Pitch</span><span class="seg" role="radiogroup" aria-label="Pitch markings"><button data-pitch="box" role="radio">Penalty box</button><button data-pitch="full" role="radio">Full pitch</button><button data-pitch="none" role="radio">Plain grass</button></span><span class="seg zoom" aria-label="Zoom"><button id="edzout" aria-label="Zoom out" title="Zoom out">−</button><button id="edzfit" title="Fit everything">Fit</button><button id="edzin" aria-label="Zoom in" title="Zoom in">+</button></span></div>
    ${window.GKPitch ? `<div data-g="pv3" class="tg"><span>3D pitch view</span><span class="seg" role="radiogroup" aria-label="3D pitch view"><button data-pv="on" role="radio">On</button><button data-pv="off" role="radio">Off</button></span><span class="pvkits" aria-label="Keeper kit colour">${Object.entries(window.GKPitch.KITS).map(([c, hex]) => `<button class="sw" data-kit="${c}" style="background:${hex}" aria-label="Keeper kit ${window.GKPitch.KIT_NAMES[c]}" title="Keeper kit: ${window.GKPitch.KIT_NAMES[c]}"></button>`).join('')}</span><button class="btn ghost sm" id="edpvprev">Preview 3D view</button></div>` : ''}
   </div>
   <div class="edmain"><div class="edcanvas"><p class="edhint" id="edhint"></p><div id="edpic"></div><div id="edpv" hidden><div class="edpvtop"><b>3D pitch view preview</b><button class="btn ghost sm" id="edpvclose">Back to editing</button></div><div class="edpvimg"></div></div></div><aside class="edprops" id="edprops"></aside></div>
  </div>`;
  document.body.appendChild(box);
  document.body.style.overflow = 'hidden';
  ed.box = box;
  box.querySelectorAll('[data-tool]').forEach(b => b.onclick = () => setTool(b.dataset.tool));
  const sm = box.querySelector('#edsmore'); sm.onclick = () => { const on = sm.getAttribute('aria-expanded') !== 'true'; sm.setAttribute('aria-expanded', on); box.querySelector('[data-g=servers]').classList.toggle('showx', on); sm.textContent = on ? '− Fewer servers' : '+ More servers (S7–S12)'; };
  box.querySelectorAll('[data-cat]').forEach(b => { if (b.tagName !== 'BUTTON') return; b.onclick = () => { box.querySelector('.edtools').dataset.cat = b.dataset.cat; box.querySelectorAll('.edcats button').forEach(x => x.setAttribute('aria-selected', x === b)); if (b.dataset.cat === 'move') setTool('select'); }; });
  box.querySelector('#edundo').onclick = undo;
  box.querySelector('#edredo').onclick = redo;
  box.querySelector('#edcancel').onclick = () => close(false);
  box.querySelector('#edsave').onclick = () => close(true);
  const rs = box.querySelector('#edreset'); if (rs) rs.onclick = () => { close(false); opts.onReset(); };
  const isMain = it => it.k === 'G' && !it.x && !it.y && !(+it.a);
  const pitchUI = () => { const mode = ed.m.full ? 'full' : ed.m.field ? 'box' : 'none'; box.querySelectorAll('[data-pitch]').forEach(b => b.setAttribute('aria-checked', b.dataset.pitch === mode)); };
  box.querySelectorAll('[data-pitch]').forEach(b => b.onclick = () => {
    const mode = b.dataset.pitch, was = ed.m.full;
    push();
    ed.m.full = mode === 'full'; ed.m.field = mode !== 'none';
    if (mode !== 'none') { if (!ed.m.items.some(isMain)) ed.m.items.unshift({k: 'G', x: 0, y: 0, a: ''}); }
    else ed.m.items = ed.m.items.filter(it => !isMain(it));
    if (was !== ed.m.full) { ed.view = fitView(ed.m); ed.viewSet = null; }
    ed.sel = null; pitchUI(); draw();
  });
  pitchUI();
  const pvUI = () => { box.querySelectorAll('[data-pv]').forEach(b => b.setAttribute('aria-checked', (b.dataset.pv === 'on') === !!ed.m.pv)); box.querySelectorAll('[data-kit]').forEach(b => { b.classList.toggle('on', !!ed.m.pv && ed.m.pv.kit === b.dataset.kit); b.disabled = !ed.m.pv; }); const pr = box.querySelector('#edpvprev'); if (pr) pr.disabled = !ed.m.pv; };
  ed.pvUI = pvUI;
  box.querySelectorAll('[data-pv]').forEach(b => b.onclick = () => { push(); ed.m.pv = b.dataset.pv === 'on' ? (ed.m.pv || {kit: 'y'}) : null; pvUI(); draw(); });
  box.querySelectorAll('[data-kit]').forEach(b => b.onclick = () => { if (!ed.m.pv) return; push(); ed.m.pv.kit = b.dataset.kit; pvUI(); draw(); });
  const pvp = box.querySelector('#edpvprev'); if (pvp) pvp.onclick = preview3d;
  const pvc = box.querySelector('#edpvclose'); if (pvc) pvc.onclick = () => { box.querySelector('#edpv').hidden = true; box.querySelector('#edpic').hidden = false; };
  pvUI();
  box.querySelector('#edzin').onclick = () => zoom(0.8);
  box.querySelector('#edzout').onclick = () => zoom(1.25);
  box.querySelector('#edzfit').onclick = () => { ed.view = fitView(ed.m); ed.viewSet = 'fit'; draw(); };
  const pic = box.querySelector('#edpic');
  pic.addEventListener('pointerdown', down);
  pic.addEventListener('pointermove', move);
  pic.addEventListener('pointerup', up);
  pic.addEventListener('pointercancel', up);
  pic.addEventListener('wheel', e => { e.preventDefault(); zoom(e.deltaY > 0 ? 1.12 : 0.89); }, {passive: false});
  pic.addEventListener('pointercancel', up);
  pic.addEventListener('wheel', e => { e.preventDefault(); zoom(e.deltaY > 0 ? 1.12 : 0.89); }, {passive: false});
  box.addEventListener('keydown', key);
  setTool('select');
  draw();
  box.querySelector('[data-tool="select"]').focus();
}
function close(save) {
  if (!ed) return;
  const {opts, m, hadView, box} = ed;
  if (ed.viewSet === 'zoom') m.view = Object.assign({}, ed.view);
  else if (ed.viewSet === 'fit') m.view = null;
  const out = serialize(m, ed.viewSet ? ed.viewSet === 'zoom' : hadView);
  box.remove(); document.body.style.overflow = '';
  ed = null;
  if (save) opts.onSave(out);
}
const push = () => { ed.undo.push(JSON.stringify(ed.m)); if (ed.undo.length > 60) ed.undo.shift(); ed.redo = []; ed.dirty = true; };
function undo() { if (!ed.undo.length) return; ed.redo.push(JSON.stringify(ed.m)); ed.m = JSON.parse(ed.undo.pop()); ed.sel = null; if (ed.pvUI) ed.pvUI(); draw(); }
function redo() { if (!ed.redo.length) return; ed.undo.push(JSON.stringify(ed.m)); ed.m = JSON.parse(ed.redo.pop()); ed.sel = null; if (ed.pvUI) ed.pvUI(); draw(); }

const HINTS = {select: 'Tap a player, piece of equipment or line to select it. Drag to move it. Drag empty grass to move around the pitch; use − and + to zoom.',
  line1: 'Press where the line starts and drag to where it ends. Start or finish on a player to attach the line to them.', line2: 'Now tap where the line ends.', place: 'Tap the pitch to place it.'};
function setTool(t) {
  ed.tool = t; ed.pend = null;
  if (/^[NR]:S([7-9]|1\d)$/.test(t)) { const g = ed.box.querySelector('[data-g=servers]'), sm = ed.box.querySelector('#edsmore'); if (g && !g.classList.contains('showx')) { g.classList.add('showx'); sm.setAttribute('aria-expanded', true); sm.textContent = '− Fewer servers'; } }
  ed.box.querySelectorAll('[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
  hint();
  draw();
}
function hint() {
  const h = ed.box.querySelector('#edhint');
  const t = ed.tool;
  h.textContent = t === 'select' ? HINTS.select : t.startsWith('L:') ? `Tap a line to label it ${t.slice(2)}, or tap the pitch to place a ${t.slice(2)} step marker.${nextIn(t) !== t ? ` The next tap moves on to ${nextIn(t).slice(2)}.` : ''}` : t.startsWith('N:') || t.startsWith('R:') ? `Tap a player to make them ${t[0] === 'R' ? 'red ' : ''}${t.slice(2)}, or tap the pitch to add ${t[0] === 'R' ? 'red' : 'blue'} server ${t.slice(2)}.${nextIn(t) !== t ? ` The next tap moves on to ${nextIn(t).slice(2)}.` : ''}` : LINES[t] ? (ed.pend ? HINTS.line2 : HINTS.line1) : HINTS.place;
}

/* overlay: hit areas, handles, selection */
function overlay({X, Y, z}) {
  const m = ed.m, sel = ed.sel;
  let o = '<g class="edov">';
  m.arrows.forEach((a, i) => {
    const mx = (a.x1 + a.x2) / 2, my = (a.y1 + a.y2) / 2, L = Math.hypot(a.x2 - a.x1, a.y2 - a.y1) || 1, nx = -(a.y2 - a.y1) / L, ny = (a.x2 - a.x1) / L;
    const b = a.bend != null ? a.bend : a.k === 'h' ? 4 : 0, cx = mx + nx * b, cy = my + ny * b;
    const on = sel && sel.t === 'a' && sel.i === i;
    o += `<path d="M${X(a.x1)} ${Y(a.y1)} Q${X(cx)} ${Y(cy)} ${X(a.x2)} ${Y(a.y2)}" stroke="${on ? '#ffb703' : 'transparent'}" stroke-width="${on ? 2 * z : 11 * z}" stroke-opacity="${on ? .9 : 0}" fill="none" ${on ? `stroke-dasharray="${4 * z} ${3 * z}"` : ''} data-hit="a${i}" style="pointer-events:stroke"/>`;
    if (!on) o += `<path d="M${X(a.x1)} ${Y(a.y1)} Q${X(cx)} ${Y(cy)} ${X(a.x2)} ${Y(a.y2)}" stroke="transparent" stroke-width="${11 * z}" fill="none" data-hit="a${i}" style="pointer-events:stroke"/>`;
    if (on) {
      o += `<circle cx="${X(a.x1)}" cy="${Y(a.y1)}" r="${5 * z}" fill="#ffb703" stroke="#0b1320" stroke-width="${1.2 * z}" data-hit="s${i}"/>`;
      o += `<circle cx="${X(a.x2)}" cy="${Y(a.y2)}" r="${5 * z}" fill="#ffb703" stroke="#0b1320" stroke-width="${1.2 * z}" data-hit="e${i}"/>`;
    }
  });
  // Each item's tap/drag area follows its drawn shape, with a small margin so it is still easy to hit on a phone.
  const dash = `fill="none" stroke="#ffb703" stroke-width="${1.1 * z}" stroke-dasharray="${2.2 * z} ${1.8 * z}" pointer-events="none"`;
  const shape = (it, extra) => {
    const x = X(it.x), y = Y(it.y), rot = +it.a || 0;
    const circ = r => `<circle cx="${x}" cy="${y}" r="${r}" ${extra}/>`;
    const rect = (l, t, w, h, deg = 0) => `<rect transform="translate(${x} ${y}) rotate(${deg})" x="${l}" y="${t}" width="${w}" height="${h}" rx="${1.5 * z}" ${extra}/>`;
    switch (it.k) {
      case 'K': case 'S': case 'A': case 'D': return circ(9.6 * z);                       // player disc r 8.2
      case 'B': return circ(5 * z);                                                         // ball r 2.6
      case 'P': return circ(5 * z);                                                         // pole r 3
      case 'Q': return circ(6.8 * z);                                                       // step badge r 5.6
      case 'O': return `<ellipse cx="${x}" cy="${y}" rx="${5 * z}" ry="${3.8 * z}" ${extra}/>`; // flat dot 3.6 x 2.4
      case 'C': return rect(-4 * z, -4.6 * z, 8 * z, 7.8 * z);                              // cone
      case 'M': return rect(-5.2 * z, -10.6 * z, 10.4 * z, 18.3 * z);                       // mannequin
      case 'H': return rect(-10 * z, -4 * z, 20 * z, 8 * z, rot);                           // hurdle, turns with it
      case 'T': { const w = Math.max(10, String(it.text || '').length * 3.9 + 4) * z; return rect(-w / 2, -7 * z, w, 9.5 * z); }
      case 'G': case 'N': {                                                                 // goals: frame and net
        const gw = it.k === 'G' ? 8 : 4, gd = it.k === 'G' ? 2 : 1.2, pad = 0.35;
        return rect(X(-gw / 2 - pad), Y(-gd - pad), X(gw + 2 * pad), Y(gd + 2 * pad), rot);
      }
      default: return circ(7 * z);
    }
  };
  m.items.forEach((it, i) => {
    const on = sel && sel.t === 'i' && sel.i === i;
    if (it.k === 'L') {
      o += `<line x1="${X(it.x)}" y1="${Y(it.y)}" x2="${X(it.x2)}" y2="${Y(it.y2)}" stroke="${on ? '#ffb703' : 'transparent'}" stroke-width="${(on ? 3 : 9) * z}" stroke-opacity="${on ? .6 : 0}" data-hit="i${i}" style="pointer-events:stroke"/>`;
      if (on) o += `<line x1="${X(it.x)}" y1="${Y(it.y)}" x2="${X(it.x2)}" y2="${Y(it.y2)}" stroke="transparent" stroke-width="${9 * z}" data-hit="i${i}" style="pointer-events:stroke"/>`;
    } else if (it.k === 'Z') {
      // Zones: grab them by their dashed border, so taps inside still reach players and the grass.
      const zx = X(Math.min(it.x, it.x2)), zy = Y(Math.min(it.y, it.y2)), zw = X(Math.abs(it.x2 - it.x)), zh = Y(Math.abs(it.y2 - it.y));
      if (on) o += `<rect x="${zx}" y="${zy}" width="${zw}" height="${zh}" rx="3" ${dash}/>`;
      o += `<rect x="${zx}" y="${zy}" width="${zw}" height="${zh}" rx="3" fill="none" stroke="transparent" stroke-width="${8 * z}" data-hit="i${i}" style="pointer-events:stroke"/>`;
    } else {
      if (on) o += shape(it, dash);
      o += shape(it, `fill="transparent" data-hit="i${i}"`);
    }
  });
  if (ed.pend) o += `<circle cx="${X(ed.pend.x)}" cy="${Y(ed.pend.y)}" r="${4 * z}" fill="#ffb703"/>`;
  return o + '</g>';
}
function draw() {
  const src = serialize(ed.m, false) + VS();
  const d = A.diagram(src || 'G', 'ed', {overlay});
  ed.box.querySelector('#edpic').innerHTML = d.svg;
  ed.box.querySelector('#edundo').disabled = !ed.undo.length;
  ed.box.querySelector('#edredo').disabled = !ed.redo.length;
  props();
}
function pt(e) {
  const svg = ed.box.querySelector('#edpic svg'), p = svg.createSVGPoint();
  p.x = e.clientX; p.y = e.clientY;
  const q = p.matrixTransform(svg.getScreenCTM().inverse());
  return {x: q.x / 10, y: q.y / 10};
}
const snap = v => Math.round(v * 2) / 2;
const playerNear = (x, y, r = 1.6) => ed.m.items.find(it => 'KSAD'.includes(it.k) && Math.hypot(it.x - x, it.y - y) < r);
function nextLabel(k) {
  const used = new Set(ed.m.items.filter(it => it.k === k).map(it => it.a));
  if (k === 'S') { for (let i = 1; i < 20; i++) if (!used.has('S' + i)) return 'S' + i; }
  if (k === 'K') return used.has('GK') || used.has('') ? (used.has('GK2') ? 'GK3' : 'GK2') : 'GK';
  if (k === 'C') return 'r'; if (k === 'O') return 'y';
  if (k === 'N' || k === 'H') return '0';
  return '';
}
function down(e) {
  if (!ed || e.button > 0) return;
  const p = pt(e), hit = e.target.closest && e.target.closest('[data-hit]');
  const h = hit ? hit.dataset.hit : null;
  if (ed.tool === 'select') {
    if (!h) { ed.sel = null; ed.drag = {kind: 'pan', sx: e.clientX, sy: e.clientY, v: Object.assign({}, ed.view), w: (ed.box.querySelector('#edpic svg') || {}).clientWidth || 300}; ed.moved = false; e.currentTarget.setPointerCapture(e.pointerId); draw(); return; }
    const i = +h.slice(1);
    push();
    if (h[0] === 'i') { ed.sel = {t: 'i', i}; const it = ed.m.items[i]; ed.drag = {kind: 'item', i, ox: p.x - it.x, oy: p.y - it.y, px: it.x, py: it.y}; }
    else if (h[0] === 'a') { ed.sel = {t: 'a', i}; ed.drag = {kind: 'arrow', i, sx: p.x, sy: p.y, a: Object.assign({}, ed.m.arrows[i])}; }
    else if (h[0] === 's' || h[0] === 'e') { ed.sel = {t: 'a', i}; ed.drag = {kind: h[0], i}; }
    ed.moved = false;
    e.currentTarget.setPointerCapture(e.pointerId);
    draw();
    return;
  }
  if (ed.tool.startsWith('L:') || ed.tool.startsWith('N:') || ed.tool.startsWith('R:')) {
    const val = ed.tool.slice(2);
    push();
    if (ed.tool.startsWith('L:')) {
      if (h && h[0] === 'a') { const i = +h.slice(1); ed.m.arrows[i].lab = val; ed.sel = {t: 'a', i}; }
      else if (h && h[0] === 'i' && ed.m.items[+h.slice(1)].k === 'Q') { const i = +h.slice(1); ed.m.items[i].a = val; ed.sel = {t: 'i', i}; }
      else { ed.m.items.push({k: 'Q', x: snap(p.x), y: snap(p.y), a: val}); ed.sel = {t: 'i', i: ed.m.items.length - 1}; }
    } else {
      const tk = ed.tool[0] === 'R' ? 'A' : 'S';
      let it = h && h[0] === 'i' ? ed.m.items[+h.slice(1)] : null;
      if (!it || !'KSAD'.includes(it.k)) it = playerNear(p.x, p.y) || it;
      if (it && 'KSAD'.includes(it.k)) { ed.m.items.forEach(x => { if (x !== it && x.k === tk && x.a === val) x.a = ''; }); it.a = val; it.k = tk; ed.sel = {t: 'i', i: ed.m.items.indexOf(it)}; }
      else { ed.m.items.forEach(x => { if (x.k === tk && x.a === val) x.a = ''; }); ed.m.items.push({k: tk, x: snap(p.x), y: snap(p.y), a: val}); ed.sel = {t: 'i', i: ed.m.items.length - 1}; }
    }
    setTool(nextIn(ed.tool));
    return;
  }
  if (LINES[ed.tool]) {
    const pl = playerNear(p.x, p.y);
    const q = pl ? {x: pl.x, y: pl.y} : {x: snap(p.x), y: snap(p.y)};
    push();
    // A line started on a player is linked to that player automatically.
    const from = ed.m.items.filter(it => PLAYERS[it.k]).map(it => [Math.hypot(it.x - q.x, it.y - q.y), it]).sort((x, y) => x[0] - y[0])[0];
    const who = from && from[0] < 1.6 ? String(from[1].a || (from[1].k === 'K' ? 'GK' : from[1].k)).replace(/[^A-Za-z0-9.\-]/g, '').slice(0, 4) : '';
    ed.m.arrows.push({k: ed.tool, x1: q.x, y1: q.y, x2: q.x, y2: q.y, lab: '', bend: null, who});
    const i = ed.m.arrows.length - 1;
    ed.sel = {t: 'a', i}; ed.drag = {kind: 'e', i, fresh: true}; ed.moved = false;
    e.currentTarget.setPointerCapture(e.pointerId);
    draw();
    return;
  }
  push();
  const k = ed.tool, x = snap(p.x), y = snap(p.y);
  if (k === 'T') ed.m.items.push({k, x, y, text: 'Text'});
  else ed.m.items.push({k, x, y, a: nextLabel(k)});
  ed.sel = {t: 'i', i: ed.m.items.length - 1};
  setTool('select');
}
function move(e) {
  if (!ed || !ed.drag) return;
  const d = ed.drag;
  if (d.kind === 'pan') { const k = 2 * d.v.W / d.w, dx = (e.clientX - d.sx) * k, dy = (e.clientY - d.sy) * k; if (Math.abs(e.clientX - d.sx) + Math.abs(e.clientY - d.sy) < 4 && !ed.moved) return; ed.moved = true; ed.view = {W: d.v.W, V: d.v.V - dy, TOP: d.v.TOP - dy, CX: (d.v.CX || 0) - dx}; ed.viewSet = 'zoom'; redrawPic(); return; }
  const p = pt(e);
  ed.moved = true;
  if (d.kind === 'item') {
    const it = ed.m.items[d.i], nx = snap(p.x - d.ox), ny = snap(p.y - d.oy), dx = nx - it.x, dy = ny - it.y;
    if (!dx && !dy) return;
    if ('KSAD'.includes(it.k)) for (const a of ed.m.arrows) {
      if (Math.hypot(a.x1 - it.x, a.y1 - it.y) < 0.3) { a.x1 += dx; a.y1 += dy; }
      if (Math.hypot(a.x2 - it.x, a.y2 - it.y) < 0.3) { a.x2 += dx; a.y2 += dy; }
    }
    if (it.k === 'L' || it.k === 'Z') { it.x2 += dx; it.y2 += dy; }
    it.x = nx; it.y = ny;
  } else if (d.kind === 'arrow') {
    const a = ed.m.arrows[d.i], dx = snap(p.x - d.sx), dy = snap(p.y - d.sy);
    Object.assign(a, {x1: d.a.x1 + dx, y1: d.a.y1 + dy, x2: d.a.x2 + dx, y2: d.a.y2 + dy});
  } else {
    const a = ed.m.arrows[d.i], pl = playerNear(p.x, p.y, 1.2), q = pl ? {x: pl.x, y: pl.y} : {x: snap(p.x), y: snap(p.y)};
    if (d.kind === 's') { a.x1 = q.x; a.y1 = q.y; } else { a.x2 = q.x; a.y2 = q.y; }
  }
  draw();
}
function up() {
  if (!ed || !ed.drag) return;
  const d = ed.drag; ed.drag = null;
  if (d.kind === 'pan') return;
  if (d.fresh) {
    const a = ed.m.arrows[d.i];
    if (!a || Math.hypot(a.x2 - a.x1, a.y2 - a.y1) < 0.8) { ed.m = JSON.parse(ed.undo.pop()); ed.sel = null; draw(); const h = ed.box.querySelector('#edhint'); if (h) h.textContent = 'Press and drag from where the line starts to where it ends.'; return; }
    setTool('select'); return;
  }
  if (!ed.moved) { ed.undo.pop(); }
}
function key(e) {
  if (!ed) return;
  const tag = (e.target.tagName || '').toLowerCase();
  if (e.key === 'Escape') { e.preventDefault(); if (ed.pend) { ed.pend = null; hint(); draw(); } else close(false); return; }
  if (tag === 'input' || tag === 'select' || tag === 'textarea') return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (!ed.sel) return;
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); del(); return; }
  const dir = {ArrowLeft: [-0.5, 0], ArrowRight: [0.5, 0], ArrowUp: [0, -0.5], ArrowDown: [0, 0.5]}[e.key];
  if (dir) { e.preventDefault(); push(); nudge(dir[0], dir[1]); draw(); }
}
function nudge(dx, dy) {
  const s = ed.sel;
  if (s.t === 'i') { const it = ed.m.items[s.i]; it.x += dx; it.y += dy; if (it.x2 != null) { it.x2 += dx; it.y2 += dy; } }
  else { const a = ed.m.arrows[s.i]; a.x1 += dx; a.x2 += dx; a.y1 += dy; a.y2 += dy; }
}
function del() {
  const s = ed.sel; if (!s) return;
  push();
  if (s.t === 'i') ed.m.items.splice(s.i, 1); else ed.m.arrows.splice(s.i, 1);
  ed.sel = null; draw();
}

// Players on the pitch that a line can be linked to, by their label (GK, S1, A1…).
const linkable = () => [...new Set(ed.m.items.filter(it => PLAYERS[it.k]).map(it => String(it.a || (it.k === 'K' ? 'GK' : it.k)).replace(/[^A-Za-z0-9.\-]/g, '').slice(0, 4)).filter(Boolean))];
/* properties panel */
function props() {
  const P = ed.box.querySelector('#edprops'), s = ed.sel;
  if (!s) { P.innerHTML = `<h3>Nothing selected</h3><p>Pick a tool above to add players, equipment or lines, or tap something on the pitch to change it.</p><p class="small">Tips: drag to move; arrow keys nudge half a yard; Delete removes; Ctrl+Z undoes. Moving a player moves the lines attached to them.</p>`; return; }
  if (s.t === 'a') {
    const a = ed.m.arrows[s.i];
    P.innerHTML = `<h3>${esc(LINES[a.k])}</h3>
     <label>Line type<select id="pk">${Object.entries(LINES).map(([k, n]) => `<option value="${k}" ${a.k === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
     <label>Step label<select id="pl">${LABELS.map(l => `<option value="${l}" ${a.lab === l ? 'selected' : ''}>${l || 'None'}</option>`).join('')}</select></label>
     <label>Linked player <span class="small">Who plays or runs this line in the animation</span><select id="pw"><option value="">Automatic (nearest player)</option>${linkable().map(l => `<option value="${esc(l)}" ${a.who === l ? 'selected' : ''}>${esc(l)}</option>`).join('')}${a.who && !linkable().includes(a.who) ? `<option value="${esc(a.who)}" selected>${esc(a.who)} (not on the pitch)</option>` : ''}</select></label>
     <label>Curve <output id="pbv">${a.bend == null ? (a.k === 'h' ? 4 : 0) : a.bend}</output><input type="range" id="pb" min="-8" max="8" step="0.5" value="${a.bend == null ? (a.k === 'h' ? 4 : 0) : a.bend}"></label>
     <div class="prow"><button class="btn ghost" id="pstraight">Straight</button><button class="btn ghost" id="pflip">Reverse direction</button></div>
     <div class="prow"><button class="btn ghost danger" id="pdel">Delete line</button></div>`;
    P.querySelector('#pk').onchange = e => { push(); a.k = e.target.value; draw(); };
    P.querySelector('#pl').onchange = e => { push(); a.lab = e.target.value; draw(); };
    P.querySelector('#pw').onchange = e => { push(); a.who = e.target.value; draw(); };
    const pb = P.querySelector('#pb');
    pb.onpointerdown = () => push();
    pb.onkeydown = () => push();
    pb.oninput = e => { a.bend = +e.target.value; P.querySelector('#pbv').textContent = a.bend; const d = A.diagram(serialize(ed.m, false) + VS(), 'ed', {overlay}); ed.box.querySelector('#edpic').innerHTML = d.svg; };
    P.querySelector('#pstraight').onclick = () => { push(); a.bend = 0; draw(); };
    P.querySelector('#pflip').onclick = () => { push(); [a.x1, a.y1, a.x2, a.y2] = [a.x2, a.y2, a.x1, a.y1]; if (a.bend != null) a.bend = -a.bend; draw(); };
    P.querySelector('#pdel').onclick = del;
    return;
  }
  const it = ed.m.items[s.i], name = PLAYERS[it.k] || EQUIP[it.k] || (it.k === 'Q' ? 'Step marker' : it.k === 'L' ? 'Guide line' : 'Zone');
  let f = '';
  if (PLAYERS[it.k]) f += `<label>Label<input id="pa" maxlength="4" value="${esc(it.a)}" placeholder="${it.k === 'K' ? 'GK' : it.k}"></label>`;
  if (PLAYERS[it.k] && window.GKPitch) {
    const PO = window.GKPitch.POSES, SD = window.GKPitch.SIDED, opts = [];
    for (const [k, n] of Object.entries(PO)) { if (SD[k]) opts.push([k + 'l', n + ' · to their left'], [k + 'r', n + ' · to their right']); else opts.push([k, n]); }
    f += `<div class="pvprops"><div class="plab">3D pitch view${ed.m.pv ? '' : ' <span class="small">(turn it on in the 3D pitch view tab)</span>'}</div>
     <label>Pose<select id="ppose"><option value="">Automatic</option>${opts.map(([v, n]) => `<option value="${v}" ${it.pose === v ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
     <label>Facing<select id="pface"><option value="">Automatic</option>${[['g', 'Towards the goal'], ['a', 'Away from the goal'], ['l', 'Left of the picture'], ['r', 'Right of the picture']].map(([v, n]) => `<option value="${v}" ${it.face === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div>`;
  }
  if (it.k === 'Q') f += `<label>Step<select id="pq">${LABELS.filter(Boolean).map(l => `<option ${it.a === l ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;
  if (it.k === 'T') f += `<label>Text<input id="pt" maxlength="30" value="${esc(it.text)}"></label>`;
  if (it.k === 'C' || it.k === 'O') f += `<div class="plab">Colour</div><div class="prow">${Object.entries(COLORS).map(([c, hex]) => `<button class="sw ${it.a === c || (!it.a && c === (it.k === 'C' ? 'o' : 'y')) ? 'on' : ''}" data-c="${c}" style="background:${hex}" aria-label="Colour ${c}"></button>`).join('')}</div>`;
  if ('NHG'.includes(it.k)) f += `<div class="plab">Rotation: ${+it.a || 0}°</div><div class="prow"><button class="btn ghost" data-r="-15">⟲ 15°</button><button class="btn ghost" data-r="15">⟳ 15°</button></div><div class="prow">${(it.k === 'N' ? [['0', 'Faces down'], ['180', 'Faces up'], ['90', 'Faces left'], ['-90', 'Faces right']] : [['0', 'Flat'], ['90', 'Upright']]).map(([v, n]) => `<button class="btn ghost" data-rs="${v}">${n}</button>`).join('')}</div>`;
  P.innerHTML = `<h3>${esc(name)}</h3>${f}<p class="small">Position: ${r1(it.x)} yd across, ${r1(it.y)} yd from the goal line.</p><div class="prow">${'KSADCOPMHBN'.includes(it.k) ? '<button class="btn ghost" id="pdup">Duplicate</button>' : ''}<button class="btn ghost danger" id="pdel">Delete</button></div>`;
  const pa = P.querySelector('#pa'); if (pa) { pa.onfocus = () => push(); pa.oninput = e => { it.a = e.target.value.replace(/[^A-Za-z0-9]/g, '').slice(0, 4); redrawPic(); }; }
  const pp = P.querySelector('#ppose'); if (pp) pp.onchange = e => { push(); if (e.target.value) it.pose = e.target.value; else delete it.pose; draw(); };
  const pf = P.querySelector('#pface'); if (pf) pf.onchange = e => { push(); if (e.target.value) it.face = e.target.value; else delete it.face; draw(); };
  const pq = P.querySelector('#pq'); if (pq) pq.onchange = e => { push(); it.a = e.target.value; draw(); };
  const ptx = P.querySelector('#pt'); if (ptx) { ptx.onfocus = () => push(); ptx.oninput = e => { it.text = e.target.value.replace(/[^A-Za-z0-9 .\-]/g, '').slice(0, 30); redrawPic(); }; }
  P.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { push(); it.a = b.dataset.c; draw(); });
  P.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { push(); it.a = String(((+it.a || 0) + +b.dataset.r + 540) % 360 - 180); draw(); });
  P.querySelectorAll('[data-rs]').forEach(b => b.onclick = () => { push(); it.a = b.dataset.rs; draw(); });
  const dup = P.querySelector('#pdup'); if (dup) dup.onclick = () => { push(); const c = Object.assign({}, it, {x: it.x + 2, y: it.y + 1}); if (c.k === 'S') c.a = nextLabel('S'); ed.m.items.push(c); ed.sel = {t: 'i', i: ed.m.items.length - 1}; draw(); };
  P.querySelector('#pdel').onclick = del;
}
function preview3d() {
  if (!ed || !ed.m.pv) return;
  const P = ed.box.querySelector('#edpv'), img = P.querySelector('.edpvimg');
  ed.box.querySelector('#edpic').hidden = true; P.hidden = false;
  img.innerHTML = '<span class="pvload">Building the pitch view…</span>';
  const src = serialize(ed.m, false) + VS();
  window.GKPitch.render(src).then(url => { if (ed) img.innerHTML = `<img src="${url}" alt="3D pitch view preview">`; }, e => { if (ed) img.innerHTML = `<span class="pvload">${esc((e && e.message) || 'The pitch view could not be drawn.')}</span>`; });
}
function redrawPic() { const d = A.diagram(serialize(ed.m, false) + VS(), 'ed', {overlay}); ed.box.querySelector('#edpic').innerHTML = d.svg; }

window.GKEditor = {open, parse, serialize};
}

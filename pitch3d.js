/* GK Technique: "Pitch view" — a 3D picture of a drill diagram with posed player models.
   A diagram gets a pitch view when its source has a "PV" line (optionally "PV <kit>" for the keeper's kit colour).
   Players can carry a pose (".set", ".w", ".divl" …) and a facing (".fg", ".fa", ".fl", ".fr") token.
   three.js is loaded from lib/ only when a pitch view is first shown. Every picture is rendered once
   into an image, so pages stay light and the PDF prints it like any other picture. */
(function () {
  const LIB = 'lib/three.min.js';
  const KITS = {y: '#f2c230', g: '#2f9e44', o: '#f97316', p: '#ec4899', k: '#1f2937', u: '#7c3aed', c: '#06b6d4'};
  const KIT_NAMES = {y: 'Yellow', g: 'Green', o: 'Orange', p: 'Pink', k: 'Black', u: 'Purple', c: 'Sky blue'};
  const TEAM = {S: {sh: '#1f4fd1', pa: '#13245e', so: '#1f4fd1'}, A: {sh: '#d62828', pa: '#ffffff', so: '#d62828'}, D: {sh: '#f4f4f4', pa: '#1f2937', so: '#f4f4f4'}};
  const POSES = {set: 'Set position', stand: 'Standing', run: 'Running', w: 'W catch (high)', bask: 'Basket catch', low: 'Low dive', div: 'Extension dive', punch: 'Punch', kick: 'Kick / strike', spread: 'Spread / star block (1v1)', kneel: 'K-barrier / kneeling', pass: 'Pass (side foot)', lob: 'Underarm serve', throw: 'Overarm throw', roll: 'Roll out'};
  const SIDED = {low: 1, div: 1, push: 1};
  const ARW = {p: '#0b0f17', s: '#ff2e43', h: '#7fd8ff', r: '#ffffff', g: '#ffe14d', d: '#ffffff'};
  const HALO = {p: '#ffffff', s: '#0b1320', h: '#0b1320', r: '#0b1320', g: '#0b1320', d: '#0b1320'};
  const COL = {y: '#ffd23f', r: '#ef4444', b: '#3b82f6', o: '#fb923c', w: '#ffffff', g: '#22c55e', k: '#111827'};
  let FIG = 1.3;                         // player models are drawn a little larger than life so they read at a distance
  const OUT_W = 1500, OUT_H = 1000;

  let loading = null;
  const load = () => window.THREE ? Promise.resolve() : (loading = loading || new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = LIB; s.async = true;
    s.onload = () => res(); s.onerror = () => { loading = null; rej(new Error('The 3D view could not load.')); };
    document.head.appendChild(s);
  }));

  /* ---- read the diagram source ---- */
  const isTok = x => /^\.[a-z]/i.test(x);
  function read(src) {
    const m = {items: [], arrows: [], field: true, full: false, kit: 'y', pv: false};
    for (const l of String(src || '').split(/[;\n]/).map(x => x.trim()).filter(Boolean)) {
      const t0 = l.split(/\s+/), who = (t0.find(x => x[0] === '@') || '').slice(1), toks = t0.filter(isTok).map(x => x.slice(1).toLowerCase());
      const t = t0.filter(x => x[0] !== '@' && !isTok(x)), k = t[0], n = t.slice(1).map(Number);
      if (k === 'PV') { m.pv = true; if (t[1] && KITS[t[1]]) m.kit = t[1]; }
      else if (k === 'F') m.field = false;
      else if (k === 'FULL') m.full = true;
      else if ('psrgdh'.includes(k) && k.length === 1 && t.length >= 5) {
        const lab = t[5] && isNaN(n[4]) ? t[5].replace(/^#/, '') : '';
        const bend = t[5] && isNaN(n[4]) ? (t[6] !== undefined ? +t[6] : null) : (t[5] !== undefined ? n[4] : null);
        m.arrows.push({k, x1: n[0], y1: n[1], x2: n[2], y2: n[3], lab, bend, who});
      } else if (k === 'T') m.items.push({k, x: n[0] || 0, y: n[1] || 0, text: t.slice(3).join(' ')});
      else if (k === 'L' || k === 'Z') m.items.push({k, x: n[0], y: n[1], x2: n[2], y2: n[3]});
      else if (k && k.length === 1 && 'GKSADCOPMNHBQ'.includes(k)) {
        const it = {k, x: n[0] || 0, y: n[1] || 0, a: t[3] || '', rot: n[2] || 0};
        for (const v of toks) { if (/^f[galr]$/.test(v)) it.face = v[1]; else if (POSES[v.replace(/[lr]$/, '')] || POSES[v]) it.pose = v; }
        m.items.push(it);
      }
    }
    if (m.full) m.field = true;
    return m;
  }

  /* ---- three.js helpers ---- */
  let R = null;
  const mats = {};
  const M = c => mats[c] || (mats[c] = new THREE.MeshLambertMaterial({color: c}));
  const B = c => mats['b' + c] || (mats['b' + c] = new THREE.MeshBasicMaterial({color: c}));

  /* ---- motion-captured players ----
     Players are a skinned mannequin moved by motion-capture clips (goalkeeping and football clips from Mixamo).
     Each clip's travel across the grass is taken out of the clip and given back by the step engine, so a player's
     spot, facing and timing still come from the drill while the body moves as a real one does.
     If the model cannot load, the jointed figures further down are used instead. */
  const MLIB = [['GLTFLoader', 'lib/GLTFLoader.js'], ['SkeletonUtils', 'lib/SkeletonUtils.js']], MGLB = 'lib/ybot.glb', MS = 1.9 / 1.8;
  let MC = null, mcLoading = null;
  const script = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
  function loadMC() {
    if (window.GKPV_NO_MOCAP) return Promise.resolve(null);
    return mcLoading || (mcLoading = (async () => {
      try {
        for (const [k, s] of MLIB) if (!THREE[k]) await script(s);
        const g = await new Promise((res, rej) => new THREE.GLTFLoader().load(MGLB, res, undefined, rej));
        MC = prepMC(g);
      } catch (e) { console.warn('Pitch view: motion-capture players unavailable, using simple figures.', e); MC = null; }
      return MC;
    })());
  }
  function prepMC(g) {
    const clips = {}, root = {};
    for (const c of g.animations) {
      const tr = c.tracks.find(t => /Hips\.position$/.test(t.name));
      if (tr) {   // keep the hips' height, take their travel out (in metres) for the engine to use
        const n = tr.times.length, x = new Float32Array(n), z = new Float32Array(n), v = tr.values;
        for (let i = 0; i < n; i++) { x[i] = v[i * 3] * .01; z[i] = v[i * 3 + 2] * .01; v[i * 3] = 0; v[i * 3 + 2] = 0; }
        const cum = new Float32Array(n); for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + Math.hypot(x[i] - x[i - 1], z[i] - z[i - 1]);
        root[c.name] = {t: tr.times, x, z, x0: x[0], z0: z[0], cum};
      }
      clips[c.name] = c;
    }
    let mesh = null; g.scene.traverse(o => { if (o.isSkinnedMesh && !mesh) mesh = o; });
    const fp = g.scene.userData.fingerPose || ((g.parser && g.parser.json.scenes[0].extras) || {}).fingerPose || {};
    const mc = {src: g.scene, clips, root, mesh, fp, geo: {}, mat: null};
    mc.region = regions(mesh);
    for (const [n, c] of Object.entries(clips)) { const r = root[n]; c.userData = {cyc: r ? r.cum[r.cum.length - 1] : 0, dir: r ? Math.atan2(r.x[r.x.length - 1] - r.x[0], r.z[r.z.length - 1] - r.z[0]) : 0}; }
    mc.loco = LOCO.filter(c => clips[c]);
    // the frame of the jog cycle whose stride matches a run-up clip's first frame, so a jog can hand over to it seamlessly
    mc.match = {};
    try {
      const mx = new THREE.AnimationMixer(g.scene), bone = n => { let b = null; g.scene.traverse(o => { if (!b && o.name === 'mixamorig' + n) b = o; }); return b; };
      const H = bone('Hips'), Lf = bone('LeftFoot'), Rf = bone('RightFoot'), v = new THREE.Vector3(), w = new THREE.Vector3();
      const feat = (c, t) => { mx.stopAllAction(); const a = mx.clipAction(clips[c]); a.play(); a.time = t; mx.update(0); g.scene.updateMatrixWorld(true); H.getWorldPosition(w); return [Lf, Rf].flatMap(b => { b.getWorldPosition(v); return [v.x - w.x, v.y, v.z - w.z]; }); };
      for (const [k, sp] of Object.entries(ACTS)) {
        if (!sp.run) continue;
        const f0 = feat(sp.c, sp.ts), J0 = clips.jog_forward; let best = 0, bd = 1e9;
        for (let t = 0; t < J0.duration; t += J0.duration / 60) { const f = feat('jog_forward', t), d = f.reduce((s, x, i) => s + (x - f0[i]) ** 2, 0); if (d < bd) { bd = d; best = t; } }
        mc.match[k] = best;
      }
      mx.stopAllAction(); mx.uncacheRoot(g.scene);
    } catch (e) { mc.match = {}; }
    return mc;
  }
  // where a clip's hips are on the grass at time t (metres, the clip's own frame)
  function rootAt(c, t) {
    const r = MC.root[c]; if (!r) return [0, 0];
    const T = r.t, n = T.length;
    if (t <= T[0]) return [r.x[0], r.z[0]]; if (t >= T[n - 1]) return [r.x[n - 1], r.z[n - 1]];
    let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (T[m] <= t) lo = m; else hi = m; }
    const k = (t - T[lo]) / (T[hi] - T[lo]); return [r.x[lo] + (r.x[hi] - r.x[lo]) * k, r.z[lo] + (r.z[hi] - r.z[lo]) * k];
  }
  // the time in a looping clip at which its hips have travelled dist metres (wrapping round the cycle)
  function distT(c, dist) {
    const r = MC.root[c], cum = r.cum, n = cum.length, C = cum[n - 1] || 1;
    let d = ((dist % C) + C) % C, lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= d) lo = m; else hi = m; }
    const k = cum[hi] > cum[lo] ? (d - cum[lo]) / (cum[hi] - cum[lo]) : 0; return r.t[lo] + (r.t[hi] - r.t[lo]) * k;
  }
  const timeD = (c, t) => { const r = MC.root[c], T = r.t; let i = 0; while (i < T.length - 1 && T[i + 1] <= t) i++; const k = i < T.length - 1 ? (t - T[i]) / (T[i + 1] - T[i]) : 0; return r.cum[i] + (i < T.length - 1 ? (r.cum[i + 1] - r.cum[i]) * k : 0); };
  // Which part of the kit each vertex is: 0 skin, 1 shirt, 2 shorts, 3 socks, 4 boots, 5 glove, 6 glove cuff, 7 hair, 8 forearm
  function regions(mesh) {
    const g = mesh.geometry, pos = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, bones = mesh.skeleton.bones;
    const bp = bones.map((b, i) => new THREE.Vector3().setFromMatrixPosition(mesh.skeleton.boneInverses[i].clone().invert()));
    const bn = bones.map(b => b.name.replace('mixamorig', '').replace(/_\d+$/, '')), P = n => bp[Math.max(0, bn.indexOf(n))];
    const GC = ['getX', 'getY', 'getZ', 'getW'].map(k => function (i) { return this[k](i); });
    const u = P('Hips').y / 99.8, cm = x => x * u, out = new Uint8Array(pos.count), v = new THREE.Vector3(), d1 = new THREE.Vector3(), d2 = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      let d = 0, w = -1; for (let k = 0; k < 4; k++) { const ww = GC[k].call(sw, i); if (ww > w) { w = ww; d = GC[k].call(si, i); } }
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.bindMatrix);
      const n = bn[d], side = /^Left/.test(n) ? 'Left' : 'Right', base = n.replace(/^(Left|Right)/, '');
      let r = 1;
      if (/^(Head|Neck)/.test(n)) { const h = P('Head'); r = n !== 'Neck' && (v.y > h.y + cm(12.5) || (v.y > h.y + cm(3) && v.z < h.z - cm(2.5))) ? 7 : 0; }
      else if (/^Hand/.test(base)) r = base === 'Hand' && v.distanceTo(P(side + 'Hand')) < cm(4) ? 6 : 5;
      else if (base === 'ForeArm') r = 8;
      else if (base === 'UpLeg') { const k = P(side + 'Leg'), h = P(side + 'UpLeg'); r = v.y > k.y + (h.y - k.y) * .48 ? 2 : 0; }
      else if (base === 'Leg') r = v.y < P(side + 'Leg').y - cm(8) ? 3 : 0;
      else if (/^(Foot|ToeBase|Toe_End)/.test(base)) r = 4;
      else if (n === 'Hips') r = v.y > P('Hips').y + cm(7) ? 1 : 2;
      out[i] = r;
    }
    return out;
  }
  function kitGeo(kit) {
    const key = [kit.sh, kit.pa, kit.so, kit.gloves ? 1 : 0, kit.cuff, kit.longSleeve].join();
    if (MC.geo[key]) return MC.geo[key];
    const g = MC.mesh.geometry.clone(), n = MC.region.length, col = new Float32Array(n * 3), skin = kit.skin || '#e0a982';
    const pal = [skin, kit.sh, kit.pa, kit.so, '#1c1c1c', kit.gloves ? '#f5f5f5' : skin, kit.gloves ? (kit.cuff || kit.sh) : skin, kit.hair || '#2f2219', kit.longSleeve === false ? skin : kit.sh].map(c => new THREE.Color(c));
    for (let i = 0; i < n; i++) { const c = pal[MC.region[i]]; col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return MC.geo[key] = g;
  }
  function body(kit) {
    const g = THREE.SkeletonUtils.clone(MC.src);
    let mesh = null; g.traverse(o => { if (o.isSkinnedMesh && !mesh) mesh = o; });
    mesh.geometry = kitGeo(kit);
    mesh.material = MC.mat || (MC.mat = new THREE.MeshLambertMaterial({vertexColors: true, skinning: true}));
    mesh.castShadow = true; mesh.frustumCulled = false;
    const bone = {}; g.traverse(o => { if (/^mixamorig/.test(o.name) && !/_\d+$/.test(o.name)) { const n = o.name.replace('mixamorig', ''); if (!bone[n]) bone[n] = o; } });
    for (const [n, q] of Object.entries(MC.fp)) { const b = bone[n.replace('mixamorig', '')]; if (b && q && q.length === 4) b.quaternion.fromArray(q); }
    g.scale.multiplyScalar(MS);
    return {root: g, mesh, bone, mixer: new THREE.AnimationMixer(g), acts: {}};
  }
  const IDLE = {goalkeeper_idle: 1, offensive_idle: 1};
  // a goalkeeper's footwork in eight directions, facing the play
  const LOCO = ['jog_forward', 'jog_forward_diagonal', 'jog_forward_diagonal_2', 'goalkeeper_sidestep', 'goalkeeper_sidestep_2', 'jog_backward', 'jog_backward_diagonal', 'jog_backward_diagonal_2'];
  const wrapA = a => ((a + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
  // Pose a body from layers of clips: [{c: clip, t: seconds, w: weight}]
  function poseMC(f, S, clock) {
    const Ls = (S && S.L && S.L.length ? S.L : [{c: 'goalkeeper_idle', t: 0, w: 1}]).filter(l => l.w > 1e-4 && MC.clips[l.c]);
    let tot = 0; for (const l of Ls) tot += l.w;
    const used = new Set(), seen = {};
    for (const l of Ls) {
      const n = seen[l.c] = (seen[l.c] || 0) + 1, key = n > 1 ? l.c + '#' + n : l.c;
      let a = f.acts[key];
      if (!a) { const clip = n > 1 ? (MC.clips[key] || (MC.clips[key] = MC.clips[l.c].clone())) : MC.clips[l.c]; a = f.acts[key] = f.mixer.clipAction(clip); a.play(); a.paused = true; }
      const dur = a.getClip().duration, t = IDLE[l.c] && clock ? (l.t + clock) % dur : l.t;
      a.enabled = true; a.setEffectiveWeight(l.w / tot); a.time = Math.max(0, Math.min(dur - 1e-3, t)); used.add(key);
    }
    for (const k in f.acts) if (!used.has(k)) f.acts[k].enabled = false;
    f.mixer.update(0);
  }
  // still poses: the frame of a clip that shows each pose
  const HOLD = {stand: ['offensive_idle', 0], set: ['goalkeeper_idle', 0], run: ['jog_forward', .2], w: ['goalkeeper_catch_2', .45], bask: ['goalkeeper_catch', .95],
    lowl: ['goalkeeper_body_block', .95], lowr: ['goalkeeper_body_block_2', .9], divl: ['goalkeeper_diving_save', 1.08], divr: ['goalkeeper_diving_save_2', 1.05],
    pushl: ['goalkeeper_diving_save', .62], pushr: ['goalkeeper_diving_save_2', .6], punch: ['goalkeeper_catch_3', 1.58], kick: ['soccer_penalty_kick', .72],
    pass: ['kick_soccerball_2', .38], throw: ['goalkeeper_overhand_throw', 1.3], lob: ['goalkeeper_pass', 1.2], roll: ['goalkeeper_pass', 1.35],
    spread: ['goalkeeper_body_block_3', .72], kneel: ['goalkeeper_body_block', 2.15]};
  /* Actions, timed so the moment that matters (ts: starts, tc: touches the ball, th: where the step leaves them,
     end: back on their feet) lines up with the ball. kz: how much of the clip's forward travel is kept.
     fit: the sideways travel is stretched or shortened so the hands reach the ball. foot / hand: what plays it. */
  const ACTS = {
    divl: {c: 'goalkeeper_diving_save', ts: .42, tc: 1.05, th: 1.65, end: 3.2, kz: .45, fit: 1, gu: 1, fly: [.7, 1.4]},
    divr: {c: 'goalkeeper_diving_save_2', ts: .4, tc: 1.02, th: 1.6, end: 3.0, kz: .45, fit: 1, gu: 1, fly: [.68, 1.3]},
    lowl: {c: 'goalkeeper_body_block', ts: .3, tc: .86, th: 1.25, end: 2.5, kz: .6, fit: 1, gu: 1, fly: [.5, .9]},
    lowr: {c: 'goalkeeper_body_block_2', ts: .28, tc: .8, th: 1.25, end: 2.35, kz: .6, fit: 1, gu: 1, fly: [.45, .85]},
    spread: {c: 'goalkeeper_body_block_3', ts: .3, tc: .72, th: 1.2, end: 3.2, kz: 1, gu: 1, fly: [.45, .95]},
    w: {c: 'goalkeeper_catch_2', ts: .05, tc: .42, th: .7},
    high: {c: 'goalkeeper_catch_4', ts: .3, tc: .85, th: 1.3},
    bask: {c: 'goalkeeper_catch', ts: .35, tc: .8, th: 1.25},
    scoop: {c: 'goalkeeper_scoop', ts: .3, tc: .75, th: 1.1},
    punch: {c: 'goalkeeper_catch_3', ts: 1.05, tc: 1.6, th: 2.05},
    recv: {c: 'kick_soccerball', ts: .1, tc: .45, th: .56, foot: 'Left'},
    kick: {c: 'soccer_penalty_kick', ts: .42, tc: .72, th: 1.45, foot: 'Right', run: 1},
    pass: {c: 'kick_soccerball_2', ts: 0, tc: .38, th: .49, foot: 'Right'},
    drop: {c: 'goalkeeper_drop_kick', ts: 1.0, tc: 2.17, th: 2.95, foot: 'Right', hand: 'Right'},
    throw: {c: 'goalkeeper_overhand_throw', ts: .4, tc: 1.38, th: 2.0, hand: 'Right'},
    roll: {c: 'goalkeeper_pass', ts: .4, tc: 1.32, th: 2.05, hand: 'Right'},
    lob: {c: 'goalkeeper_pass', ts: .4, tc: 1.22, th: 1.95, hand: 'Right'}
  };
  function mesh(geo, m, par, pos, cast = true) { const o = new THREE.Mesh(geo, m); o.castShadow = cast; if (pos) o.position.set(pos[0], pos[1], pos[2]); par.add(o); return o; }
  function limb(par, len, r1, r2, m) {
    const g = new THREE.Group(); par.add(g);
    mesh(new THREE.SphereGeometry(r1, 14, 10), m, g);
    mesh(new THREE.CylinderGeometry(r1, r2, len, 14), m, g, [0, -len / 2, 0]);
    const end = new THREE.Group(); end.position.y = -len; g.add(end);
    return {g, end};
  }

  /* A player model: about 1.9 units tall, facing +Z, feet on y=0 once grounded. */
  function person(kit) {
    const root = new THREE.Group();
    const sh = M(kit.sh), pa = M(kit.pa), so = M(kit.so), sk = M(kit.skin || '#e0a982'), hair = M(kit.hair || '#2f2219');
    const glove = kit.gloves ? M('#f5f5f5') : sk, cuff = kit.gloves ? M(kit.cuff || kit.sh) : sk;
    mesh(new THREE.SphereGeometry(1, 16, 12), pa, root).scale.set(.17, .12, .12);
    const torso = new THREE.Group(); root.add(torso);
    mesh(new THREE.CylinderGeometry(.2, .155, .52, 16), sh, torso, [0, .28, 0]).scale.set(1, 1, .62);
    mesh(new THREE.SphereGeometry(1, 16, 12), sh, torso, [0, .52, 0]).scale.set(.22, .07, .12);
    mesh(new THREE.CylinderGeometry(.045, .05, .1, 10), sk, torso, [0, .6, 0]);
    const head = new THREE.Group(); head.position.y = .64; torso.add(head);
    mesh(new THREE.SphereGeometry(.105, 18, 14), sk, head, [0, .1, 0]).scale.set(1, 1.15, 1.05);
    mesh(new THREE.SphereGeometry(.112, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2.1), hair, head, [0, .115, -.01]).scale.set(1, 1.05, 1.05);
    const arm = side => {
      const s = new THREE.Group(); s.position.set(.215 * side, .49, 0); torso.add(s);
      const u = limb(s, .3, .058, .047, sh), f = limb(u.end, .27, .047, .04, kit.longSleeve === false ? sk : sh);
      const hand = new THREE.Group(); f.end.add(hand);
      if (kit.gloves) { mesh(new THREE.BoxGeometry(.105, .15, .055), glove, hand, [0, -.07, 0]); mesh(new THREE.BoxGeometry(.11, .035, .06), cuff, hand, [0, -.005, 0]); }
      else mesh(new THREE.SphereGeometry(.045, 10, 8), sk, hand, [0, -.03, 0]);
      return {s, u, f, hand};
    };
    const leg = side => {
      const h = new THREE.Group(); h.position.set(.1 * side, -.02, 0); root.add(h);
      const t = limb(h, .45, .088, .062, sk);
      mesh(new THREE.CylinderGeometry(.098, .092, .16, 14), pa, h, [0, -.07, 0]);
      const s = limb(t.end, .43, .06, .042, so);
      mesh(new THREE.CylinderGeometry(.063, .061, .05, 12), M('#ffffff'), t.end, [0, -.06, 0]);
      const b = new THREE.Group(); s.end.add(b);
      mesh(new THREE.BoxGeometry(.095, .07, .26), M('#1c1c1c'), b, [0, -.03, .07]);
      return {h, t, s, b};
    };
    return {root, torso, head, aL: arm(1), aR: arm(-1), lL: leg(1), lR: leg(-1)};
  }

  /* Poses. Rotations are radians on the model's joints; the model faces +Z and its own left is +X.
     Positions come from coaching material on each technique (set position, W and basket catches,
     collapse/low dive, extension dive, punching, kicking, side-foot pass, overarm throw, roll out). */
  const P = {
    stand: {torso: [.02, 0, 0], head: [0, 0, 0], hL: [0, 0, .05], hR: [0, 0, -.05], kL: .05, kR: .05, sL: [.05, 0, .14], sR: [.05, 0, -.14], fL: -.15, fR: -.15},
    set: {torso: [.32, 0, 0], head: [-.38, 0, 0], hL: [-.55, 0, .14], hR: [-.55, 0, -.14], kL: .95, kR: .95, bL: -.4, bR: -.4, sL: [-.8, 0, .32], sR: [-.8, 0, -.32], fL: -.85, fR: -.85},
    run: {torso: [.22, 0, 0], head: [-.2, 0, 0], hL: [-.85, 0, .04], hR: [.45, 0, -.04], kL: .9, kR: 1.25, bL: -.2, bR: .2, sL: [.65, 0, .1], sR: [-.75, 0, -.1], fL: -1.35, fR: -1.45},
    w: {torso: [.1, 0, 0], head: [-.18, 0, 0], hL: [-.22, 0, .11], hR: [-.22, 0, -.11], kL: .42, kR: .42, bL: -.2, bR: -.2, sL: [-2.25, 0, .5], sR: [-2.25, 0, -.5], fL: -.85, fR: -.85, ball: [0, .02, .12]},
    bask: {torso: [.38, 0, 0], head: [-.1, 0, 0], hL: [-.45, 0, .1], hR: [-.45, 0, -.1], kL: .75, kR: .75, bL: -.3, bR: -.3, sL: [-.35, 0, .18], sR: [-.35, 0, -.18], fL: -1.55, fR: -1.55, ball: [0, .1, -.02]},
    low: {root: [0, -.1, -1.5], lift: .02, torso: [-.05, 0, 0], head: [-.15, 0, .25], hL: [0, 0, .08], hR: [-.7, 0, -.15], kL: .1, kR: 1.1, sL: [0, 0, 2.6], sR: [0, 0, -2.75], fL: 0, fR: .05, ball: [.16, .02, .05]},
    div: {root: [0, -.15, -1.22], lift: .5, torso: [-.05, 0, 0], head: [-.1, 0, .2], hL: [0, 0, .06], hR: [-.95, 0, -.25], kL: .05, kR: 1.35, bR: -.3, sL: [0, 0, 2.95], sR: [0, 0, -2.92], fL: 0, fR: 0, ball: [.13, .04, 0]},
    punch: {lift: .35, torso: [-.05, 0, 0], head: [-.35, 0, 0], hL: [-.15, 0, .06], hR: [-1.25, 0, -.06], kL: .35, kR: 1.6, bR: -.3, sL: [-2.95, 0, .12], sR: [-.6, 0, -.35], fL: -.05, fR: -1.3, ball: [0, .25, 0], ballHand: 'L'},
    kick: {torso: [-.18, 0, 0], head: [.15, 0, 0], hL: [.15, 0, .06], hR: [-1.3, 0, -.04], kL: .25, kR: .25, bR: .35, sL: [-.2, 0, 1.15], sR: [.5, 0, -.9], fL: -.3, fR: -.4, ball: 'footR'},
    pass: {torso: [.08, .2, 0], head: [.1, 0, 0], hL: [-.05, 0, .08], hR: [-.55, -1.1, -.1], kL: .35, kR: .35, sL: [-.2, 0, .75], sR: [.25, 0, -.6], fL: -.4, fR: -.4, ball: 'footR'},
    throw: {torso: [-.12, .45, 0], head: [.05, -.35, 0], hL: [-.55, 0, .05], hR: [.35, 0, -.05], kL: .45, kR: .2, sL: [-1.3, 0, .2], sR: [-2.9, 0, -.25], fL: -.3, fR: -1.2, ball: [0, .05, -.05], ballHand: 'R'},
    lob: {torso: [.18, .1, 0], head: [-.25, 0, 0], hL: [-.4, 0, .05], hR: [.3, 0, -.05], kL: .4, kR: .3, bR: .2, sL: [-.35, 0, .3], sR: [-1.25, 0, -.12], fL: -.5, fR: -.25, ball: [0, -.04, .08], ballHand: 'R'},
    spread: {torso: [.3, 0, 0], head: [-.35, 0, 0], hL: [-.25, 0, .8], hR: [-.25, 0, -.8], kL: .55, kR: .55, bL: -.3, bR: -.3, sL: [-.5, 0, 1.15], sR: [-.5, 0, -1.15], fL: -.25, fR: -.25},
    kneel: {torso: [.55, 0, 0], head: [-.5, 0, 0], hL: [-1.25, 0, .12], hR: [-.05, 0, -.18], kL: 1.35, kR: 1.55, bL: -.3, bR: .6, sL: [-.55, 0, .12], sR: [-.55, 0, -.12], fL: -.55, fR: -.55, ball: [0, .02, .14]},
    push: {root: [0, 0, -.38], torso: [.2, 0, -.1], head: [-.25, 0, .15], hL: [-.55, 0, .5], hR: [.05, 0, -.05], kL: 1.05, kR: .2, bL: -.3, bR: .3, sL: [-.7, 0, 1.7], sR: [-1.1, 0, .5], fL: -.2, fR: -.35},
    roll: {torso: [.85, .1, 0], head: [-.7, 0, 0], hL: [-1.1, 0, .06], hR: [.2, 0, -.06], kL: 1.5, kR: 1.2, bR: .5, sL: [-.45, 0, .2], sR: [-.15, 0, -.1], fL: -.15, fR: -.1, ball: [0, 0, .04], ballHand: 'R'}
  };
  function pose(k, name) {
    const base = P[name] ? name : name.replace(/[lr]$/, ''), p = P[base] || P.stand, side = SIDED[base] && /r$/.test(name) ? -1 : 1;
    const set = (o, v) => o.rotation.set(v[0], v[1], v[2]);
    set(k.torso, p.torso || [0, 0, 0]); set(k.head, p.head || [0, 0, 0]);
    set(k.lL.h, p.hL); set(k.lR.h, p.hR); k.lL.s.g.rotation.set(p.kL || 0, 0, 0); k.lR.s.g.rotation.set(p.kR || 0, 0, 0);
    k.lL.b.rotation.set(p.bL || 0, 0, 0); k.lR.b.rotation.set(p.bR || 0, 0, 0);
    set(k.aL.s, p.sL); set(k.aR.s, p.sR); k.aL.f.g.rotation.set(p.fL || 0, 0, 0); k.aR.f.g.rotation.set(p.fR || 0, 0, 0);
    set(k.root, p.root || [0, 0, 0]);
    return {p, side};
  }

  /* ---- scene parts ---- */
  function stripes() {
    const cv = document.createElement('canvas'); cv.width = 16; cv.height = 64;
    const c = cv.getContext('2d'); c.fillStyle = '#3e8d41'; c.fillRect(0, 0, 16, 64); c.fillStyle = '#4a9a4b'; c.fillRect(0, 0, 16, 32);
    const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.NearestFilter; return t;
  }
  function flat(par, pts, w, color, y, opacity) {   // a ribbon lying on the grass through the points
    if (pts.length < 2) return;
    const pos = [], idx = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1, nx = -dz / L * w / 2, nz = dx / L * w / 2;
      const yy = pts[i][2] != null ? pts[i][2] : y; pos.push(pts[i][0] + nx, yy, pts[i][1] + nz, pts[i][0] - nx, yy, pts[i][1] - nz);
      if (i) { const j = 2 * i; idx.push(j - 2, j, j - 1, j - 1, j, j + 1); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.MeshBasicMaterial({color, side: THREE.DoubleSide, transparent: opacity < 1, opacity, depthWrite: opacity >= 1, polygonOffset: true, polygonOffsetFactor: -1 - y * 40});
    const o = new THREE.Mesh(g, m); o.receiveShadow = false; par.add(o); return o;
  }
  function tri(par, tip, dir, len, w, color, y) {
    const [ux, uz] = dir, nx = -uz, nz = ux, bx = tip[0] - ux * len, bz = tip[1] - uz * len;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([tip[0], y, tip[1], bx + nx * w / 2, y, bz + nz * w / 2, bx - nx * w / 2, y, bz - nz * w / 2], 3));
    const o = new THREE.Mesh(g, new THREE.MeshBasicMaterial({color, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 - y * 40})); par.add(o); return o;
  }
  const line = (par, x1, z1, x2, z2, w = .12) => flat(par, [[x1, z1], [x2, z2]], w, '#f4f7f4', .004, .82);
  function arc(par, cx, cz, r, a0, a1, w = .12) { const pts = []; for (let i = 0; i <= 40; i++) { const a = a0 + (a1 - a0) * i / 40; pts.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]); } flat(par, pts, w, '#f4f7f4', .004, .82); }
  function markings(S, m, ext) {
    const g = new THREE.Group(); S.add(g);
    const end = (z, d) => {
      line(g, -22, z, -22, z + 18 * d); line(g, 22, z, 22, z + 18 * d); line(g, -22, z + 18 * d, 22, z + 18 * d);
      line(g, -10, z, -10, z + 6 * d); line(g, 10, z, 10, z + 6 * d); line(g, -10, z + 6 * d, 10, z + 6 * d);
      mesh(new THREE.CircleGeometry(.2, 20), B('#f4f7f4'), g, [0, .005, z + 12 * d], false).rotation.x = -Math.PI / 2;
      const a = Math.acos(6 / 10); arc(g, 0, z + 12 * d, 10, d > 0 ? Math.PI / 2 - a : -Math.PI / 2 - a, d > 0 ? Math.PI / 2 + a : -Math.PI / 2 + a);
    };
    if (m.full) {
      line(g, -32, 0, 32, 0); line(g, -32, 100, 32, 100); line(g, -32, 0, -32, 100); line(g, 32, 0, 32, 100); line(g, -32, 50, 32, 50);
      arc(g, 0, 50, 10, 0, Math.PI * 2); end(0, 1); end(100, -1);
    } else { line(g, Math.min(-40, ext[0]), 0, Math.max(40, ext[1]), 0); end(0, 1); }
  }
  function netTex() {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const c = cv.getContext('2d');
    c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = 2; c.beginPath(); for (let i = 0; i <= 64; i += 16) { c.moveTo(i, 0); c.lineTo(i, 64); c.moveTo(0, i); c.lineTo(64, i); } c.stroke();
    const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
  }
  function goal(S, x, z, rotDeg, gw, gh, gd) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = -rotDeg * Math.PI / 180; S.add(g);
    const W = M('#ffffff'), r = gw > 5 ? .065 : .045;
    mesh(new THREE.CylinderGeometry(r, r, gh, 12), W, g, [-gw / 2, gh / 2, 0]); mesh(new THREE.CylinderGeometry(r, r, gh, 12), W, g, [gw / 2, gh / 2, 0]);
    mesh(new THREE.CylinderGeometry(r, r, gw + r * 2, 12), W, g, [0, gh, 0]).rotation.z = Math.PI / 2;
    const thin = M('#d9d9d9'), rr = r * .5;
    for (const sx of [-1, 1]) { mesh(new THREE.CylinderGeometry(rr, rr, gd, 8), thin, g, [sx * gw / 2, .02, -gd / 2]).rotation.x = Math.PI / 2; mesh(new THREE.CylinderGeometry(rr, rr, gd * 1.15, 8), thin, g, [sx * gw / 2, gh * .55, -gd / 2]).rotation.x = Math.PI / 2 + .55; }
    mesh(new THREE.CylinderGeometry(rr, rr, gw, 8), thin, g, [0, .02, -gd], false).rotation.z = Math.PI / 2;
    const tex = netTex(), nm = (rx, ry) => { const t = tex.clone(); t.needsUpdate = true; t.repeat.set(rx / .5, ry / .5); return new THREE.MeshBasicMaterial({map: t, transparent: true, side: THREE.DoubleSide, depthWrite: false}); };
    const back = mesh(new THREE.PlaneGeometry(gw, gh * .3), nm(gw, gh * .3), g, [0, gh * .15, -gd], false);
    const slope = Math.hypot(gd, gh * .7), sl = mesh(new THREE.PlaneGeometry(gw, slope), nm(gw, slope), g, [0, gh * .3 + gh * .35, -gd / 2], false); sl.rotation.x = -Math.atan2(gd, gh * .7);
    for (const sx of [-1, 1]) {
      const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(gd, 0); sh.lineTo(gd, gh * .3); sh.lineTo(0, gh); sh.lineTo(0, 0);
      const sg = new THREE.ShapeGeometry(sh), uv = sg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * gd, uv.getY(i) * gh);
      const side = mesh(sg, nm(1, 1), g, [sx * gw / 2, 0, 0], false); side.rotation.y = Math.PI / 2;
    }
    void back;
  }
  function label(S, text, x, y, z, opt = {}) {
    const fs = 64, cv = document.createElement('canvas'), c = cv.getContext('2d');
    c.font = `700 ${fs}px Barlow, Arial, sans-serif`;
    const w = Math.max(fs * 1.25, c.measureText(text).width + fs * .7), h = fs * 1.25;
    cv.width = Math.ceil(w + 8); cv.height = Math.ceil(h + 8);
    c.font = `700 ${fs}px Barlow, Arial, sans-serif`;
    c.fillStyle = opt.bg || '#0d1726'; c.strokeStyle = opt.ring || '#ffffff'; c.lineWidth = 5;
    const r = h / 2; c.beginPath(); c.moveTo(4 + r, 4); c.lineTo(4 + w - r, 4); c.arc(4 + w - r, 4 + r, r, -Math.PI / 2, Math.PI / 2); c.lineTo(4 + r, 4 + h); c.arc(4 + r, 4 + r, r, Math.PI / 2, Math.PI * 1.5); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = opt.color || '#ffffff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, cv.width / 2, cv.height / 2 + 3);
    const t = new THREE.CanvasTexture(cv); t.anisotropy = 4;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({map: t, depthTest: opt.depth !== false, depthWrite: false}));
    const sc = opt.size || .9; sp.scale.set(sc * cv.width / cv.height, sc, 1); sp.position.set(x, y, z); sp.renderOrder = 5; S.add(sp); return sp;
  }
  function cone(S, x, z, col) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.scale.setScalar(1.35); S.add(g); const m = M(col);
    mesh(new THREE.BoxGeometry(.42, .04, .42), m, g, [0, .02, 0]);
    mesh(new THREE.ConeGeometry(.15, .42, 20), m, g, [0, .25, 0]);
    mesh(new THREE.CylinderGeometry(.075, .1, .07, 20), M('#ffffff'), g, [0, .23, 0]);
  }
  function mannequin(S, x, z, face) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = face; S.add(g); const m = M('#26364a'), d = M('#1a2533');
    mesh(new THREE.CylinderGeometry(.03, .03, .55, 8), d, g, [0, .28, 0]);
    mesh(new THREE.CylinderGeometry(.24, .2, .04, 20), d, g, [0, .02, 0]);
    mesh(new THREE.BoxGeometry(.5, 1.05, .14), m, g, [0, 1.05, 0]);
    mesh(new THREE.CylinderGeometry(.08, .08, .5, 8), m, g, [-.29, 1.25, 0]).rotation.z = .12;
    mesh(new THREE.CylinderGeometry(.08, .08, .5, 8), m, g, [.29, 1.25, 0]).rotation.z = -.12;
    mesh(new THREE.SphereGeometry(.15, 16, 12), m, g, [0, 1.78, 0]);
  }
  function hurdle(S, x, z, rot) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = -rot * Math.PI / 180; S.add(g);
    const o = M('#f97316'), w = M('#ffffff');
    mesh(new THREE.BoxGeometry(1.5, .07, .05), o, g, [0, .34, 0]);
    for (const sx of [-.78, .78]) { mesh(new THREE.BoxGeometry(.06, .38, .06), w, g, [sx, .19, 0]); mesh(new THREE.BoxGeometry(.06, .04, .4), w, g, [sx, .02, 0]); }
  }
  function ball(S, x, y, z) {
    const g = new THREE.Group(); g.position.set(x, y, z); S.add(g);
    mesh(new THREE.SphereGeometry(.15, 22, 16), M('#ffffff'), g);
    const p = M('#2a2a2a'); for (const v of [[0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]]) { const s = mesh(new THREE.SphereGeometry(.052, 10, 8), p, g, v.map(c => c * .118), false); s.scale.set(1, 1, .45); s.lookAt(0, 0, 0); }
    return g;
  }

  /* arrows on the grass, like the top-down diagram's */
  function arrows(S, m, players) {
    const near = (x, y) => players.some(p => Math.hypot(p.x - x, p.y - y) < .4);
    const drawn = [];
    let tags = [];
    for (const r of m.arrows) { const n0 = S.children.length; try {
      let {x1, y1, x2, y2} = r;
      const L0 = Math.hypot(x2 - x1, y2 - y1) || 1, ux = (x2 - x1) / L0, uy = (y2 - y1) / L0;
      if (near(x1, y1)) { x1 += ux * .55; y1 += uy * .55; }
      if (near(x2, y2)) { x2 -= ux * .7; y2 -= uy * .7; }
      let bend = r.bend != null ? r.bend : 0;
      if (r.bend == null) { const tw = drawn.filter(o => Math.hypot(o[0] - r.x1, o[1] - r.y1) < 1.6 && Math.hypot(o[2] - r.x2, o[3] - r.y2) < 1.6).length; if (tw) bend = .9 * tw; }
      drawn.push([r.x1, r.y1, r.x2, r.y2]);
      const nx = -uy, ny = ux, cx = (x1 + x2) / 2 + nx * bend, cy = (y1 + y2) / 2 + ny * bend;
      const Q = t => [(1 - t) ** 2 * x1 + 2 * (1 - t) * t * cx + t * t * x2, (1 - t) ** 2 * y1 + 2 * (1 - t) * t * cy + t * t * y2];
      const L = Math.hypot(x2 - x1, y2 - y1), N = Math.max(12, Math.ceil(L * 3));
      const pts = []; for (let i = 0; i <= N; i++) { const t = i / N; let [px, py] = Q(t); if (r.k === 'd' && t < .9) { const off = Math.sin(t * L * 2.4) * .3; px += nx * off; py += ny * off; } pts.push([px, py]); }
      const head = .62, w = {p: .2, s: .26, h: .24, r: .17, g: .22, d: .15}[r.k], col = ARW[r.k];
      const [ex, ey] = pts[pts.length - 1], [bx, by] = Q(1 - Math.min(.3, head / Math.max(L, .1))), dl = Math.hypot(ex - bx, ey - by) || 1, dir = [(ex - bx) / dl, (ey - by) / dl];
      // shorten the line under the arrow head
      let acc = 0; const body = [pts[pts.length - 1]]; for (let i = pts.length - 2; i >= 0; i--) { acc += Math.hypot(pts[i][0] - pts[i + 1][0], pts[i][1] - pts[i + 1][1]); body.unshift(pts[i]); }
      const cut = []; acc = 0; for (let i = pts.length - 1; i > 0; i--) { acc += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); if (acc >= head * .8) { cut.push(...pts.slice(0, i)); break; } }
      const line = cut.length > 1 ? cut : pts.slice(0, 2);
      const dashed = r.k === 'p' || r.k === 'g' ? [.08, .34] : r.k === 'r' ? [.5, .38] : null;
      const run = (seg, ww, c, y, op) => flat(S, seg, ww, c, y, op);
      const pieces = [];
      if (dashed) {
        let d = 0, on = true, cur = [line[0]], lim = dashed[0];
        for (let i = 1; i < line.length; i++) {
          let a = line[i - 1], b = line[i], segL = Math.hypot(b[0] - a[0], b[1] - a[1]);
          while (d + segL >= lim) {
            const t = (lim - d) / segL, p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
            if (on) { cur.push(p); pieces.push(cur); }
            cur = [p]; on = !on; segL -= lim - d; a = p; d = 0; lim = on ? dashed[0] : dashed[1];
          }
          d += segL; if (on) cur.push(b);
        }
        if (on && cur.length > 1) pieces.push(cur);
      } else pieces.push(line);
      for (const seg of pieces) {
        const s2 = seg.length === 2 && dashed && dashed[0] < .1 ? [seg[0], [seg[0][0] + dir[0] * .01, seg[0][1] + dir[1] * .01]] : seg;
        if (dashed && dashed[0] < .1) { const c0 = s2[0]; const dot = mesh(new THREE.CircleGeometry(w * .62, 14), new THREE.MeshBasicMaterial({color: col, polygonOffset: true, polygonOffsetFactor: -3}), S, [c0[0], .012, c0[1]], false); dot.rotation.x = -Math.PI / 2; const hal = mesh(new THREE.CircleGeometry(w * .95, 14), new THREE.MeshBasicMaterial({color: HALO[r.k], transparent: true, opacity: .55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2}), S, [c0[0], .008, c0[1]], false); hal.rotation.x = -Math.PI / 2; continue; }
        run(seg, w + .12, HALO[r.k], .007, .5); run(seg, w, col, .011, 1);
      }
      tri(S, [ex + dir[0] * .06, ey + dir[1] * .06], dir, head + .1, head * .95 + .1, HALO[r.k], .009);
      tri(S, [ex, ey], dir, head, head * .82, col, .013);
      if (r.lab) {
        let best = null, bs = -1;
        for (const tt of [.5, .38, .62, .28, .72]) for (const sd of [1, -1]) {
          const [qx, qy] = Q(tt), lx = qx + nx * .95 * sd, ly = qy + ny * .95 * sd;
          const dp = Math.min(99, ...players.map(p => Math.hypot(p.x - lx, p.y - ly))), dt = Math.min(99, ...tags.map(p => Math.hypot(p[0] - lx, p[1] - ly)));
          const sc = Math.min(dp / 1.6, dt / 1.3, 1); if (sc > bs + 1e-6) { bs = sc; best = [lx, ly]; } if (sc >= 1) break;
        }
        tags.push(best);
        label(S, r.lab, best[0], .32, best[1], {ring: col === '#0b0f17' ? '#ffffff' : col, size: .62});
      }
    } finally { r._meshes = S.children.slice(n0); } }   // each line's pieces, so the animation can fade lines not played yet
  }

  /* ---- build and photograph the scene ---- */
  function scene(src, anim) {
    const m = read(src);
    const A = window.GKapp;
    let v = A && A.diagram ? A.diagram(String(src || 'G'), 'pvfit').view : {W: 24, V: 24, top: -3, cx: 0};
    const S = new THREE.Scene(); S.background = new THREE.Color('#9cc9e6');
    S.add(new THREE.HemisphereLight('#ffffff', '#3d6e2f', .78));
    const sun = new THREE.DirectionalLight('#ffffff', .8); S.add(sun); S.add(sun.target);
    const cxw = v.cx || 0, midZ = (v.top + v.V) / 2, span = Math.max(v.W * 2, v.V - v.top);
    sun.position.set(cxw - span * .35, span * 1.1, midZ + span * .5); sun.target.position.set(cxw, 0, midZ);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0005;
    Object.assign(sun.shadow.camera, {left: -span * .9, right: span * .9, top: span * .9, bottom: -span * .9, near: 1, far: span * 4}); sun.shadow.radius = 3;
    const focus = [];
    const grass = stripes(); grass.repeat.set(1, 400 / 6);
    const ground = mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshLambertMaterial({map: grass}), S, [0, 0, 0], false);
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
    if (m.field) markings(S, m, [cxw - v.W - 30, cxw + v.W + 30]);
    // zones and guide lines
    for (const it of m.items) {
      if (it.k === 'Z') {
        const x0 = Math.min(it.x, it.x2), x1 = Math.max(it.x, it.x2), z0 = Math.min(it.y, it.y2), z1 = Math.max(it.y, it.y2);
        const f = mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), new THREE.MeshBasicMaterial({color: '#ffffff', transparent: true, opacity: .12, depthWrite: false}), S, [(x0 + x1) / 2, .006, (z0 + z1) / 2], false); f.rotation.x = -Math.PI / 2;
        const edge = [[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]];
        for (let i = 0; i < 4; i++) { const a = edge[i], b = edge[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let d = 0; d < L; d += .9) { const t0 = d / L, t1 = Math.min(1, (d + .5) / L); flat(S, [[a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0], [a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1]], .1, '#ffffff', .008, .75); } }
      } else if (it.k === 'L') {
        const L = Math.hypot(it.x2 - it.x, it.y2 - it.y) || 1;
        for (let d = 0; d < L; d += .55) { const t0 = d / L, t1 = Math.min(1, (d + .3) / L); flat(S, [[it.x + (it.x2 - it.x) * t0, it.y + (it.y2 - it.y) * t0], [it.x + (it.x2 - it.x) * t1, it.y + (it.y2 - it.y) * t1]], .1, '#ffffff', .008, .85); }
      }
    }
    if (m.full) { goal(S, 0, 100, 180, 8, 8 / 3, 2); focus.push([-4, 3, 102.5], [4, 3, 102.5]); }
    const people = m.items.filter(it => 'KSAD'.includes(it.k));
    { const xs = m.items.map(i => i.x).concat(m.arrows.flatMap(a => [a.x1, a.x2])), zs = m.items.map(i => i.y).concat(m.arrows.flatMap(a => [a.y1, a.y2]));
      const span = xs.length ? Math.max(Math.max(...xs) - Math.min(...xs), (Math.max(...zs) - Math.min(...zs)) * 1.5) : 20;
      FIG = 1.3 * Math.max(1, Math.min(span > 60 ? 2.6 : 1.6, span / 26)); }   // wider drills get slightly bigger figures so they still read
    const keepers = people.filter(p => p.k === 'K');
    for (const it of m.items) {
      switch (it.k) {
        case 'G': goal(S, it.x, it.y, +it.a || 0, 8, 8 / 3, 2); focus.push([it.x - 4, 3.2, it.y - 2], [it.x + 4, 3.2, it.y - 2]); break;
        case 'N': goal(S, it.x, it.y, +it.a || 0, 4, 1.3, 1.2); break;
        case 'C': cone(S, it.x, it.y, COL[it.a] || COL.o); break;
        case 'O': { const d = mesh(new THREE.CylinderGeometry(.24, .26, .025, 22), M(COL[it.a] || COL.y), S, [it.x, .013, it.y]); d.receiveShadow = true; break; }
        case 'P': mesh(new THREE.CylinderGeometry(.035, .035, 1.9, 10), M('#ffd23f'), S, [it.x, .95, it.y]); mesh(new THREE.CylinderGeometry(.16, .18, .05, 16), M('#1a1a1a'), S, [it.x, .025, it.y]); focus.push([it.x, 1.9, it.y]); break;
        case 'M': { const k = keepers[0]; mannequin(S, it.x, it.y, k ? Math.atan2(k.x - it.x, k.y - it.y) : Math.PI); focus.push([it.x, 1.9, it.y]); break; }
        case 'H': hurdle(S, it.x, it.y, +it.a || 0); break;
        case 'B': ball(S, it.x, .15, it.y); break;
        case 'T': if (it.text) label(S, it.text, it.x, .6, it.y, {bg: 'rgba(11,19,32,.82)', size: .75}); break;
        case 'Q': label(S, (it.a || '').replace(/^#/, ''), it.x, .45, it.y, {size: .7}); break;
      }
    }
    // players
    const ORD = 'ABCDEFGH123456789', ordered = m.arrows.slice().sort((a, b) => (a.lab ? ORD.indexOf(a.lab) : 99) - (b.lab ? ORD.indexOf(b.lab) : 99));
    const actors = [];
    for (const it of people) {
      // Pose and facing come from what the player does in the drill, taken in step order (A, B, C…).
      const lab0 = String(it.a || (it.k === 'K' ? 'GK' : '')).toUpperCase();
      const from = a => a.who ? a.who.toUpperCase() === lab0 : Math.hypot(a.x1 - it.x, a.y1 - it.y) < 1.6;
      const outs = ordered.filter(from), ballOut = outs.filter(a => 'psdh'.includes(a.k));
      let name = it.pose, yaw, out = null;
      if (it.k === 'K') {
        // where the keeper goes: their spot plus the ends of their own movement lines
        const spots = [[it.x, it.y]].concat(outs.filter(a => a.k === 'g' || a.k === 'r').map(a => [a.x2, a.y2]));
        const inc = ordered.filter(a => !from(a) && 'psh'.includes(a.k) && spots.some(q => Math.hypot(a.x2 - q[0], a.y2 - q[1]) < 3));
        if (!name) name = inc.some(a => a.k === 'h') ? 'w' : inc.length ? 'set' : ballOut[0] ? ({p: 'roll', s: 'kick', h: 'throw', d: 'run'}[ballOut[0].k]) : 'set';
        const pool = inc.length ? inc.map(a => [a.x1, a.y1]) : people.filter(p => p !== it && p.k !== 'K').map(p => [p.x, p.y]);
        if (pool.length) { const c = pool.reduce((t, p) => [t[0] + p[0], t[1] + p[1]], [0, 0]); yaw = Math.atan2(c[0] / pool.length - it.x, c[1] / pool.length - it.y); } else yaw = 0;
        // a diving keeper in the still picture faces the shooter and dives across the goal to the side the shot goes
        const dv = /^(div|low)([lr])?$/.exec(name);
        if (dv) {
          let shot = null, db = 8; for (const a of ordered) { if (from(a) || !'psh'.includes(a.k)) continue; const d = Math.hypot(a.x2 - it.x, a.y2 - it.y); if (d < db && d > .5) { db = d; shot = a; } }
          if (shot) {
            yaw = Math.atan2(shot.x1 - it.x, shot.y1 - it.y);
            const rx = shot.x2 - it.x, rz = shot.y2 - it.y, lxAx = Math.cos(yaw), lzAx = -Math.sin(yaw);
            const across = Math.abs(rx) > .3 ? Math.sign(rx) * lxAx : rx * lxAx + rz * lzAx;
            name = dv[1] + (across > 0 ? 'l' : 'r');
          }
        }
      } else {
        out = ballOut[0] || outs[0] || null;
        if (!name) name = out ? ({p: 'pass', s: 'kick', h: 'kick', r: 'run', d: 'run'}[out.k] || 'stand') : 'stand';
      }
      const tgt = (x, y) => Math.atan2(x - it.x, y - it.y);
      if (it.face === 'g') yaw = Math.PI; else if (it.face === 'a') yaw = 0; else if (it.face === 'l') yaw = -Math.PI / 2; else if (it.face === 'r') yaw = Math.PI / 2;
      else if (it.k === 'K') {}
      else if (out && Math.hypot(out.x2 - it.x, out.y2 - it.y) > .5) yaw = tgt(out.x2, out.y2);
      else { const k = keepers.slice().sort((a, b) => Math.hypot(a.x - it.x, a.y - it.y) - Math.hypot(b.x - it.x, b.y - it.y))[0]; yaw = k ? tgt(k.x, k.y) : Math.PI; }
      const kit = it.k === 'K' ? {sh: KITS[m.kit] || KITS.y, pa: '#1f2937', so: KITS[m.kit] || KITS.y, gloves: true, cuff: m.kit === 'k' ? '#ffd23f' : '#1f2937'} : Object.assign({longSleeve: false}, TEAM[it.k]);
      if (anim) name = it.k === 'K' ? 'set' : 'stand';   // the animation starts everyone in a ready position
      if (MC) {   // a motion-capture player, posed at the frame of a clip that shows the pose
        const f = body(kit), holder = new THREE.Group(); holder.add(f.root); holder.scale.set(FIG, FIG, FIG);
        const place = new THREE.Group(); place.add(holder); place.rotation.y = yaw; place.position.set(it.x, 0, it.y); S.add(place);
        poseMC(f, J(name).S, 0); place.updateMatrixWorld(true);
        const base = name.replace(/[lr]$/, ''), p = P[base] || P.stand, wp = (b, v = new THREE.Vector3()) => f.bone[b].getWorldPosition(v);
        if (p.ball && !anim) {
          let at;
          if (p.ball === 'footR') { at = wp('RightToeBase'); const fw = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)); at.addScaledVector(fw, base === 'kick' ? .1 : .22); at.y = .15; }
          else if (p.ballHand) at = wp((p.ballHand === 'L' ? 'Left' : 'Right') + 'HandMiddle1');
          else at = wp('LeftHandMiddle1').add(wp('RightHandMiddle1')).multiplyScalar(.5);
          ball(S, at.x, Math.max(.15, at.y), at.z);
        }
        const hd = wp("Head"), top = Math.max(hd.y + .22 * FIG, .5 * FIG);
        const lab = it.a || (it.k === 'K' ? 'GK' : '');
        const tag = !lab ? null : label(S, lab, hd.x, top + .42 * FIG, hd.z, {bg: it.k === 'K' ? (KITS[m.kit] || KITS.y) : TEAM[it.k].sh, color: it.k === 'K' && 'yoc'.includes(m.kit) || it.k === 'D' ? '#111111' : '#ffffff', ring: '#ffffff', size: .48 * FIG});
        focus.push([it.x, top + 1, it.y]);
        actors.push({it, k: null, f, holder, place, tag, lab: String(lab).toUpperCase(), isK: it.k === 'K', x: it.x, z: it.y, yaw, pose: name, home: {x: it.x, z: it.y, yaw, pose: name}});
        continue;
      }
      const k = person(kit);
      const {p, side} = pose(k, name);
      const holder = new THREE.Group(); holder.add(k.root); holder.scale.set(side * FIG, FIG, FIG);
      const place = new THREE.Group(); place.add(holder); place.rotation.y = yaw; place.position.set(it.x, 0, it.y); S.add(place);
      place.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(k.root);
      place.position.y = -box.min.y + (p.lift || 0) * FIG;
      place.updateMatrixWorld(true);
      if (p.ball && !anim) {
        const at = new THREE.Vector3();
        if (p.ball === 'footR') { k.lR.b.getWorldPosition(at); const f = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)); at.addScaledVector(f, name === 'kick' ? .12 : .3); at.y = Math.max(.15, at.y - .05); }
        else if (p.ballHand) { (p.ballHand === 'L' ? k.aL : k.aR).hand.getWorldPosition(at); const o = new THREE.Vector3(...p.ball).applyQuaternion(holder.getWorldQuaternion(new THREE.Quaternion())); o.x *= side; at.add(o.multiplyScalar(FIG)); }
        else { const a = new THREE.Vector3(), b = new THREE.Vector3(); k.aL.hand.getWorldPosition(a); k.aR.hand.getWorldPosition(b); at.copy(a.add(b).multiplyScalar(.5)); const o = new THREE.Vector3(p.ball[0] * side, p.ball[1], p.ball[2]).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw); if (p.root) o.applyAxisAngle(new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)).normalize(), 0); at.add(o.multiplyScalar(FIG)); }
        ball(S, at.x, Math.max(.15, at.y), at.z);
      }
      const top = new THREE.Box3().setFromObject(place).max.y;
      const lab = it.a || (it.k === 'K' ? 'GK' : '');
      const tag = !lab ? null : label(S, lab, it.x, top + .42 * FIG, it.y, {bg: it.k === 'K' ? (KITS[m.kit] || KITS.y) : TEAM[it.k].sh, color: it.k === 'K' && 'yoc'.includes(m.kit) || it.k === 'D' ? '#111111' : '#ffffff', ring: '#ffffff', size: .48 * FIG});
      focus.push([it.x, top + 1, it.y]);
      actors.push({it, k, holder, place, tag, lab: String(lab).toUpperCase(), isK: it.k === 'K', x: it.x, z: it.y, yaw, pose: name, home: {x: it.x, z: it.y, yaw, pose: name}});
    }
    arrows(S, m, people);
    // what the camera must show: the diagram's area on the grass, plus anything standing in it
    const xs = [], zs = [];
    for (const it of m.items) { xs.push(it.x); zs.push(it.y); if (it.x2 != null) { xs.push(it.x2); zs.push(it.y2); } if (it.k === 'G') { xs.push(it.x - 4.5, it.x + 4.5); zs.push(it.y - 2); } }
    for (const a of m.arrows) { xs.push(a.x1, a.x2); zs.push(a.y1, a.y2); }
    if (!xs.length) { xs.push(cxw - v.W, cxw + v.W); zs.push(v.top, v.V); }
    let x0 = Math.min(...xs) - 1.8, x1 = Math.max(...xs) + 1.8, z0 = Math.min(...zs) - 1.2, z1 = Math.max(...zs) + 2;
    if (x1 - x0 < 14) { const c = (x0 + x1) / 2; x0 = c - 7; x1 = c + 7; }
    if (z1 - z0 < 8) z1 = z0 + 8;
    v = Object.assign({}, v, {cx: (x0 + x1) / 2, W: (x1 - x0) / 2, top: z0, V: z1});
    for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) focus.push([x, 0, z]);
    return {S, sun, focus, v, actors, m, fig: FIG};
  }

  function frame(cam, focus, v) {
    const ELEV = v.V - v.top > 45 ? 1.0 : .62, aspect = OUT_W / OUT_H, cxw = v.cx || 0;
    const target = new THREE.Vector3(cxw, 0, (v.top + v.V) / 2), dir = new THREE.Vector3(0, Math.sin(ELEV), Math.cos(ELEV));
    const pts = focus.map(p => new THREE.Vector3(p[0], p[1], p[2]));
    const fits = (d, tg) => { cam.position.copy(tg).addScaledVector(dir, d); cam.lookAt(tg); cam.updateMatrixWorld(); cam.updateProjectionMatrix(); let b = [1, 1, -1, -1]; for (const p of pts) { const q = p.clone().project(cam); if (q.z > 1) return null; b = [Math.min(b[0], q.x), Math.min(b[1], q.y), Math.max(b[2], q.x), Math.max(b[3], q.y)]; } return b; };
    const solve = tg => { let lo = 2, hi = 400; for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2, b = fits(mid, tg); if (b && b[0] > -.96 && b[1] > -.95 && b[2] < .96 && b[3] < .93) hi = mid; else lo = mid; } return hi; };
    let d = solve(target);
    for (let k = 0; k < 3; k++) {
      const b = fits(d, target); if (!b) break;
      const hy = Math.tan(cam.fov * Math.PI / 360) * d, hx = hy * aspect;
      const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
      target.addScaledVector(right, (b[0] + b[2]) / 2 * hx).addScaledVector(new THREE.Vector3(up.x, 0, up.z).normalize(), (b[1] + b[3]) / 2 * hy / Math.sin(ELEV));
      d = solve(target);
    }
    return fits(d, target);
  }

  // trim empty grass above and below, keeping the picture between 3:2 and 2:1
  function rows(nb) {
    let y0 = Math.max(0, Math.floor((1 - nb[3]) / 2 * OUT_H - 40)), y1 = Math.min(OUT_H, Math.ceil((1 - nb[1]) / 2 * OUT_H + 40));
    if (y1 - y0 < OUT_W / 2) { const c = (y0 + y1) / 2; y0 = Math.max(0, Math.round(c - OUT_W / 4)); y1 = Math.min(OUT_H, y0 + OUT_W / 2); y0 = y1 - OUT_W / 2; }
    return [y0, y1];
  }
  async function render(src) {
    await load(); await loadMC();
    if (!R) {
      const cv = document.createElement('canvas'); cv.width = OUT_W; cv.height = OUT_H;
      R = new THREE.WebGLRenderer({canvas: cv, antialias: true, preserveDrawingBuffer: true});
      R.setPixelRatio(1); R.setSize(OUT_W, OUT_H, false); R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
    }
    const {S, focus, v} = scene(src);
    const cam = new THREE.PerspectiveCamera(32, OUT_W / OUT_H, .1, 800);
    const nb = frame(cam, focus, v) || [-1, -1, 1, 1];
    S.fog = new THREE.Fog('#8fc3e8', cam.position.length() * 2.2, cam.position.length() * 4);
    R.render(S, cam);
    const [y0, y1] = rows(nb);
    const cut = document.createElement('canvas'); cut.width = OUT_W; cut.height = y1 - y0;
    cut.getContext('2d').drawImage(R.domElement, 0, y0, OUT_W, y1 - y0, 0, 0, OUT_W, y1 - y0);
    const url = cut.toDataURL('image/jpeg', .9);
    S.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material.map) o.material.map.dispose(); });
    return url;
  }


  /* ---- live 3D animation, driven by the diagram's Play / step buttons (animate.js) ----
     The steps are the same as the top-down animation: lettered lines in order (A, B, C… then 1, 2, 3…),
     unlettered lines one at a time after them. Balls travel along passes, shots and served balls (served balls
     arc through the air); runs, dribbles and goalkeeper movements move their player. Poses blend smoothly:
     a server winds into the kick or pass, a runner strides, and a goalkeeper the ball comes to brings the hands
     up to catch it, or dives for it when it is wide of them. Lines of steps not played yet are faded. */
  const ORDER = 'ABCDEFGH123456789';
  const ACT = {pass: 1, kick: 1, throw: 1, roll: 1, lob: 1, run: 1, punch: 1};
  let RL = null, liveOwner = null;
  function steps(m) {
    const lettered = m.arrows.filter(a => a.lab).sort((a, b) => ORDER.indexOf(a.lab) - ORDER.indexOf(b.lab)), out = [];
    for (const a of lettered) { const last = out[out.length - 1]; if (last && last.lab === a.lab) last.arrows.push(a); else out.push({lab: a.lab, arrows: [a]}); }
    for (const a of m.arrows.filter(a => !a.lab)) out.push({lab: '', arrows: [a]});
    // A line with no letter that leads straight into a lettered line belongs to that step ("S3 dribbles in and shoots":
    // the dribble ends where the shot starts). Its own place in the list is kept but left empty, so the step count
    // matches the top-down animation.
    for (const u of out.filter(x => !x.lab && x.arrows.length)) {
      const a = u.arrows[0]; if (!'drg'.includes(a.k)) continue;
      const st = out.find(x => x.lab && x.arrows.some(b => 'psh'.includes(b.k) && Math.hypot(b.x1 - a.x2, b.y1 - a.y2) < 1.2));
      if (st) { st.arrows.unshift(a); u.arrows = []; u.merged = st.lab; }
    }
    out.forEach((x, i) => x.i = i);
    return out;
  }
  // A pose as joint angles, with left/right poses turned into the same body (no mirroring), so any two can blend.
  const JK = ['torso', 'head', 'hL', 'hR', 'sL', 'sR', 'root'], JS = ['kL', 'kR', 'bL', 'bR', 'fL', 'fR', 'lift'];
  const mir = v => [v[0], -v[1], -v[2]];
  function J(name, flip) {
    const base = P[name] ? name : name.replace(/[lr]$/, ''), p = P[base] || P.stand;
    let m = SIDED[base] && /r$/.test(name) ? !flip : !!flip;
    const o = {}; for (const k of JK) o[k] = (p[k] || [0, 0, 0]).slice(); for (const k of JS) o[k] = p[k] || 0;
    if (m) {
      [o.hL, o.hR] = [mir(o.hR), mir(o.hL)]; [o.sL, o.sR] = [mir(o.sR), mir(o.sL)]; o.torso = mir(o.torso); o.head = mir(o.head); o.root = mir(o.root);
      [o.kL, o.kR] = [o.kR, o.kL]; [o.bL, o.bR] = [o.bR, o.bL]; [o.fL, o.fR] = [o.fR, o.fL];
    }
    if (MC) {   // the same pose as a frame of a motion-capture clip
      const side = SIDED[base] ? ((/r$/.test(name) ? 1 : 0) ^ (flip ? 1 : 0) ? 'r' : 'l') : '', h = HOLD[base + side] || HOLD[base] || HOLD.stand;
      const c = MC.clips[h[0]], t = base === 'run' && flip && c ? (h[1] + c.duration / 2) % c.duration : h[1];
      o.S = {L: [{c: h[0], t, w: 1}]};
    }
    return o;
  }
  // a frame of a clip as a pose (the jointed figure keeps a stand-in)
  const JC = (c, t, fb) => Object.assign(J(fb || 'stand'), {S: {L: [{c, t, w: 1}]}});
  function mixS(a, b, w) {
    if (!a || !b) return b || a;
    const L = [];
    const add = (l, k) => { if (l.w * k < .004) return; const q = L.find(x => x.c === l.c && Math.abs(x.t - l.t) < 1e-3); if (q) q.w += l.w * k; else L.push({c: l.c, t: l.t, w: l.w * k}); };
    a.L.forEach(l => add(l, 1 - w)); b.L.forEach(l => add(l, w));
    L.sort((x, y) => y.w - x.w); return {L: L.slice(0, 4)};
  }
  function mix(a, b, w) {
    if (w <= 0) return a; if (w >= 1) return b;
    const o = {}; for (const k of JK) o[k] = a[k].map((v, i) => v + (b[k][i] - v) * w); for (const k of JS) o[k] = a[k] + (b[k] - a[k]) * w;
    if (a.S || b.S) o.S = mixS(a.S, b.S, w);
    return o;
  }
  function setJ(k, o) {
    const r = (g, v) => g.rotation.set(v[0], v[1], v[2]);
    r(k.torso, o.torso); r(k.head, o.head); r(k.lL.h, o.hL); r(k.lR.h, o.hR); r(k.aL.s, o.sL); r(k.aR.s, o.sR); r(k.root, o.root);
    k.lL.s.g.rotation.set(o.kL, 0, 0); k.lR.s.g.rotation.set(o.kR, 0, 0); k.lL.b.rotation.set(o.bL, 0, 0); k.lR.b.rotation.set(o.bR, 0, 0);
    k.aL.f.g.rotation.set(o.fL, 0, 0); k.aR.f.g.rotation.set(o.fR, 0, 0);
  }
  const clamp = v => Math.max(0, Math.min(1, v)), smooth = t => t * t * (3 - 2 * t);
  const turn = (a, b, w) => { let d = ((b - a + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI; return a + d * w; };
  /* What the step text says each player does. The text of a step is split into clauses by who they are about
     ("S1 shoots low, GK dives" → S1: "shoots low", GK: "dives"), and the words in a player's clause pick their pose. */
  /* What the step text says each player does. Each step is split into short clauses ("S1 shoots low, GK dives";
     "then rolls the ball to S3"); a clause belongs to the player it starts with, or to the player before it when it
     starts with no one ("…, then rolls it out" is still the goalkeeper). "for the GK to claim" and "for a smother"
     belong to the goalkeeper. The words in a player's clauses pick their pose. */
  function mentions(actors) {
    const kinds = {}; for (const a of actors) kinds[a.it.k] = (kinds[a.it.k] || 0) + 1;
    return actors.map(a => {
      const w = [];
      if (a.lab && a.lab.length > 1) w.push(a.lab.replace(/[^A-Z0-9]/g, ''));
      if (a.isK && kinds.K === 1) w.push('GK', 'GKs', 'goalkeeper', 'Goalkeeper', 'keeper', 'Keeper');
      if (a.it.k === 'S' && kinds.S === 1) w.push('server', 'Server');
      if (a.it.k === 'A' && kinds.A === 1) w.push('attacker', 'Attacker');
      if (a.it.k === 'D' && kinds.D === 1) w.push('defender', 'Defender');
      return {a, re: w.length ? new RegExp('(^|[^A-Za-z0-9])(' + w.join('|') + ')(?![A-Za-z0-9])') : null};
    }).filter(x => x.re);
  }
  function said(text, actors) {
    const out = new Map(), M = mentions(actors), keepers = actors.filter(a => a.isK);
    const add = (a, t) => { for (const b of actors) if (b === a || (a.lab && b.lab === a.lab)) out.set(b, (out.get(b) || '') + ' ' + t); };
    let prev = null;
    for (const part of String(text || '').split(/[.;!?]|,|\s(?:then|and then|while|before|after|as)\s/i)) {
      const t = part.trim(); if (!t) continue;
      let first = null, at = 1e9;
      for (const {a, re} of M) { const m = re.exec(t); if (m && m.index < at) { at = m.index; first = a; } }
      const cond = /^(if|once|when|as|until) (the )?(\w+) /i.exec(t), cA = cond && M.find(x => x.re.test(' ' + cond[3] + ' '));
      if (cA) { add(cA.a, t); prev = cA.a; continue; }   // "If the GK claims, ...": the condition is the goalkeeper's
      const before = t.slice(0, at + 1);
      const lead = first && at <= 12 && !/^(if|once|when|as)\b/i.test(before.trim()) && !/\b(to|for|into|from|at|with|towards?|onto|past|behind|between|around|of|by)\s+(the\s+)?.?$/i.test(before) ? first : null;
      const who = lead || prev || null;
      if (who) add(who, t);
      if (lead) for (const {a, re} of M) { if (a === lead) continue; const m = re.exec(t); if (m && m.index > at && /^[^A-Za-z0-9]*[A-Za-z0-9]*\s*(,|and|&|or)\s*(the\s+)?$/.test(t.slice(at, m.index + 1).replace(/^\S+/, ''))) add(a, t); }
      // "for the GK to claim", "for GK2 to save": the verb after belongs to that player
      for (const {a, re} of M) { const m = new RegExp('(?:for |so |that )(the )?' + re.source.replace(/^\(\^\|\[\^A-Za-z0-9\]\)/, '') + ' (?:to|can|will|must|should|then) (\\w+( \\w+)?)').exec(t); if (m) add(a, m[m.length - 2]); }
      // "for a smother / for a low dive / for a bubble": what the goalkeeper does
      const fa = /for an? ((?:low |high |\w+ )?(?:dive|smother|scoop|catch|save|block|claim|punch|tip|parry|w catch|basket catch|collapse dive|extension dive))/i.exec(t);
      if (fa && keepers.length === 1) add(keepers[0], fa[1]);
      if (lead) prev = lead;
    }
    return out;
  }
  // how a goalkeeper deals with a ball coming to them
  function saveCue(t) {
    t = ' ' + (t || '').toLowerCase() + ' ';
    if (/punch/.test(t)) return 'punch';
    if (/smother|spread|star ?jump|starfish|x[- ]?save|blocks?\b|block save|makes? (him|her|them)self big/.test(t)) return 'spread';
    if (/k[- ]?barrier|kneel|long barrier|knee down/.test(t)) return 'kneel';
    if (/extension|extends?|full stretch|power dive|top corner|high dive/.test(t)) return 'div';
    if (/collapse|low dive|dives?\b|diving|bottom corner/.test(t)) return 'low';
    if (/\bw\b|w[- ]?(catch|shape)|contour|high catch|above (the |his |her |their )?head|catch(es)? (it )?high/.test(t)) return 'w';
    if (/basket|scoop|chest|cradle|stomach|at the body/.test(t)) return 'bask';
    if (/tips?\b|parr|deflect/.test(t)) return 'tip';
    if (/catch|claims?|collect|gather|saves?\b|holds?\b|secures?/.test(t)) return 'auto';
    if (/\bsets?\b|set position|ready/.test(t)) return 'set';
    return null;
  }
  // how a player plays the ball: the kind of line first (a shot is always struck), then their words
  function playCue(t, isK, kind) {
    t = ' ' + (t || '').toLowerCase().replace(/\bfor an? (\w+[- ]?){1,3}/g, ' ') + ' ';
    const first = re => { const m = re.exec(t); return m ? m.index : 1e9; };
    const at = {
      over: first(/overarm|javelin|sling/), throw: first(/\bthrows?\b|thrown|throwing/), lob: first(/underarm|by hand|hand[- ]?serve|tosses|toss\b|lobs?\b/),
      roll: first(/\b(rolls?|bowls?)\b/), kick: first(/volley|kicks?\b|punt|shoots?|shot|strikes?|drives?\b|chips?|cross|bubble|curl|finish|fires?|goal kick|half[- ]?volley|clears?|pings?/),
      pass: first(/pass|plays?\b|lays?\b|feeds?|squares?|slides?|switch|distribut|touch/)
    };
    const by = Object.entries(at).filter(e => e[1] < 1e9).sort((x, y) => x[1] - y[1]).map(e => e[0]);
    if (kind === 's') return isK && by[0] === 'throw' ? 'throw' : 'kick';
    const w = by[0];
    if (kind === 'h') return w === 'over' || (isK && w === 'throw') ? 'throw' : w === 'lob' || w === 'throw' ? 'lob' : 'kick';
    if (w === 'over' || (isK && w === 'throw')) return 'throw';
    if (w === 'lob' || w === 'throw') return 'lob';
    if (w === 'roll') return 'roll';
    if (w === 'pass' || w === 'kick') return 'pass';
    return isK ? 'roll' : 'pass';
  }

  function controller(fig) {
    if (fig._pv3) return fig._pv3;
    const box = fig.querySelector(':scope > .pvimg');
    let L = null, busy = null, token = 0;
    // the steps written beside this diagram (session page or the designer), by their letter
    function stepTexts() {
      const host = fig.closest('.prog, .dzblock'), m = new Map(), all = [];
      if (!host) return {m, all: '', lines: []};
      host.querySelectorAll('ol.steps li').forEach(li => { const l = ((li.querySelector('.lbl') || {}).textContent || '').trim(); const t = li.textContent.replace(l, '').trim(); all.push(t); if (l) m.set(l, (m.get(l) || '') + ' ' + t); });
      host.querySelectorAll('.dzstep:not(.cp1)').forEach(d => { const l = ((d.querySelector('select') || {}).value || '').trim(), t = ((d.querySelector('input') || {}).value || '').trim(); all.push(t); if (l) m.set(l, (m.get(l) || '') + ' ' + t); });
      const setup = host.querySelector('.setup, textarea[data-p$=".setup"]');
      return {m, all: all.join(' '), lines: all.filter(Boolean), setup: setup ? (setup.value || setup.textContent || '') : ''};
    }
    async function build() {
      if (L) return L;
      if (busy) return busy;
      busy = (async () => {
        await load(); await loadMC();
        if (!RL) { RL = new THREE.WebGLRenderer({antialias: true}); RL.shadowMap.enabled = true; RL.shadowMap.type = THREE.PCFSoftShadowMap; RL.domElement.className = 'pvlive'; }
        const sc = scene(box.dataset.src, true);
        const cam = new THREE.PerspectiveCamera(32, OUT_W / OUT_H, .1, 800);
        const nb = frame(cam, sc.focus, sc.v) || [-1, -1, 1, 1], [y0, y1] = rows(nb);
        cam.setViewOffset(OUT_W, OUT_H, 0, y0, OUT_W, y1 - y0); cam.updateProjectionMatrix();
        sc.S.fog = new THREE.Fog('#8fc3e8', cam.position.length() * 2.2, cam.position.length() * 4);
        sc.sun.shadow.mapSize.set(1024, 1024);
        const balls = [0, 1, 2, 3].map(() => {   // one ball per line of play in a step ("S3 or S4" plays two at once)
          const ball = new THREE.Group(); sc.S.add(ball);
          mesh(new THREE.SphereGeometry(.15, 22, 16), M('#ffffff'), ball);
          const pt = M('#2a2a2a'); for (const v of [[0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]]) { const d = mesh(new THREE.SphereGeometry(.052, 10, 8), pt, ball, v.map(c => c * .118), false); d.scale.set(1, 1, .45); d.lookAt(0, 0, 0); }
          ball.visible = false; ball.userData.last = null; return ball;
        });
        for (const a of sc.actors) { a.home.j = J(a.home.pose); a.holder.scale.set(sc.fig, sc.fig, sc.fig); }
        for (const r of sc.m.arrows) for (const o of r._meshes || []) { const ms = o.material; if (!ms) continue; o.userData.op = ms.opacity; ms.transparent = true; }
        L = Object.assign(sc, {cam, h: y1 - y0, balls, seq: steps(sc.m), owner: null});
        if (MC) {   // a server's first strike starts from where their run-up begins, so they stand there from the start
          L.dry = new Set(); L.homeFix = new Map(); L.pair = null;
          try { home(); for (const st of L.seq) plan(st)(1); } catch (e) { console.warn(e); }
          for (const [a, h] of L.homeFix) Object.assign(a.home, {x: h.x, z: h.z, yaw: h.yaw});
          L.dry = null; L.seq = steps(sc.m); L.pair = null; home();
        }
        return L;
      })();
      try { return await busy; } finally { busy = null; }
    }
    function mount() {
      if (liveOwner && liveOwner !== api) liveOwner.clear(true);
      liveOwner = api;
      const w = Math.max(320, Math.min(OUT_W, Math.round((box.clientWidth || 600) * Math.min(2, window.devicePixelRatio || 1))));
      RL.setPixelRatio(1); RL.setSize(w, Math.round(w * L.h / OUT_W), false);
      if (RL.domElement.parentNode !== box) box.appendChild(RL.domElement);
      box.classList.add('live');
    }
    const draw = () => { if (L && liveOwner === api) RL.render(L.S, L.cam); };
    const F = () => L.fig;
    let V1 = null;
    function apply(a) {
      if (a.f) {
        a.place.rotation.set(0, a.yaw, 0);
        // an idle clip's weight shifts move the hips over planted feet: give that travel back so the feet stay still
        let ox = 0, oz = 0;
        for (const l of (a.j.S && a.j.S.L) || []) if (IDLE[l.c] && L.clock) { const c = MC.clips[l.c], r0 = rootAt(l.c, l.t), r1 = rootAt(l.c, (l.t + L.clock) % c.duration); ox += (r1[0] - r0[0]) * l.w; oz += (r1[1] - r0[1]) * l.w; }
        const sw = (a.j.S && a.j.S.L || []).reduce((t, l) => t + l.w, 0) || 1, ow = toW(a.yaw, ox / sw * MS * F(), oz / sw * MS * F());
        a.place.position.set(a.x + ow[0], 0, a.z + ow[1]);
        poseMC(a.f, a.j.S, L.clock || 0); a.place.updateMatrixWorld(true);
        if (a.tag) { const h = a.f.bone.Head.getWorldPosition(V1 || (V1 = new THREE.Vector3())); a.tag.position.set(h.x, Math.max(h.y + .22 * F(), .5 * F()) + .42 * F(), h.z); }
        return;
      }
      setJ(a.k, a.j);
      a.place.rotation.set(0, a.yaw, 0); a.place.position.set(a.x, 0, a.z); a.place.updateMatrixWorld(true);
      const bx = new THREE.Box3().setFromObject(a.k.root);
      a.place.position.y = -bx.min.y + a.j.lift * F() + (a.bob || 0); a.place.updateMatrixWorld(true);
      if (a.tag) a.tag.position.set(a.x, bx.max.y - bx.min.y + a.j.lift * F() + .42 * F(), a.z);
    }
    const bonePos = (a, b) => a.f.bone[b].getWorldPosition(new THREE.Vector3());
    const hands = a => a.f ? bonePos(a, 'LeftHandMiddle1').add(bonePos(a, 'RightHandMiddle1')).multiplyScalar(.5) : hands0(a);
    const hands0 = a => { const p = new THREE.Vector3(), q = new THREE.Vector3(); a.k.aL.hand.getWorldPosition(p); a.k.aR.hand.getWorldPosition(q); return p.add(q).multiplyScalar(.5); };
    const feet = (a, yaw) => new THREE.Vector3(a.x + Math.sin(yaw) * .42 * F(), .15, a.z + Math.cos(yaw) * .42 * F());
    function putBall(i, v) {   // move a ball, rolling it the way it travels
      const b = L.balls[Math.min(i, L.balls.length - 1)], last = b.userData.last;
      if (last) { const dx = v.x - last.x, dz = v.z - last.z, d = Math.hypot(dx, dz); if (d > 1e-4 && d < 3) b.rotateOnWorldAxis(new THREE.Vector3(dz / d, 0, -dx / d), d / .15); }
      b.position.copy(v); b.userData.last = v.clone(); b.visible = true;
    }
    const hideBalls = () => L.balls.forEach(b => { b.visible = false; b.userData.last = null; });
    function fade(i) {   // lines of steps after i are faded; -1 fades all
      L.seq.forEach((st, j) => st.arrows.forEach(r => (r._meshes || []).forEach(o => { if (o.material) o.material.opacity = (o.userData.op != null ? o.userData.op : 1) * (j <= i ? 1 : .18); })));
    }
    function home() {
      // a drill that says the goalkeeper starts on their knees starts them kneeling
      const tx = stepTexts(), first = (tx.lines.slice(0, 2).join(' ') + ' ' + (tx.setup || '')).toLowerCase(), knees = /starts? (on|from) (his |her |their |the )?knees|kneeling start|starts? kneeling/.test(first);
      L.T0 = 0; L.clock = 0;
      for (const a of L.actors) { Object.assign(a, a.home); a.j = knees && a.isK ? J('kneel') : a.home.j; if (knees && a.isK) a.pose = 'kneel'; a.bob = 0; a.gu = null; apply(a); }
      hideBalls(); L.owner = null;
    }
    const byWho = w => w ? L.actors.find(a => a.lab === w.toUpperCase()) : null;
    const nearest = (x, z, r, pred) => { let best = null, d = r; for (const a of L.actors) { if (pred && !pred(a)) continue; const e = Math.hypot(a.x - x, a.z - z); if (e < d) { d = e; best = a; } } return best; };
    const curve = (x1, z1, cx, cz, x2, z2) => t => [(1 - t) ** 2 * x1 + 2 * (1 - t) * t * cx + t * t * x2, (1 - t) ** 2 * z1 + 2 * (1 - t) * t * cz + t * t * z2];
    function ctrl(r) {
      const L0 = Math.hypot(r.x2 - r.x1, r.y2 - r.y1) || 1, nx = -(r.y2 - r.y1) / L0, nz = (r.x2 - r.x1) / L0, b = r.bend != null ? r.bend : 0;
      return [(r.x1 + r.x2) / 2 + nx * b, (r.y1 + r.y2) / 2 + nz * b];
    }
    const neutral = a => a.isK ? 'set' : 'stand';
    // motion capture: a clip's travel, turned to the player's facing and scaled to the figures
    const MSF = () => MS * F();   // metres of a clip to figure units (plan() has its own MS)
    const toW = (yaw, lx, lz) => [lx * Math.cos(yaw) + lz * Math.sin(yaw), -lx * Math.sin(yaw) + lz * Math.cos(yaw)];
    // a clip's travel from t0 to t, scaled to the figures; kx / kz stretch only the airborne part (fly), so planted feet never slide
    const mcD = (c, t, t0, kx = 1, kz = 1, fly) => {
      const a = rootAt(c, t), b = rootAt(c, t0), s = MS * F();
      if (!fly) return [(a[0] - b[0]) * kx * s, (a[1] - b[1]) * kz * s];
      const cl = x => Math.max(fly[0], Math.min(fly[1], x)), fa = rootAt(c, cl(t)), fb = rootAt(c, cl(t0));
      return [(a[0] - b[0] + (kx - 1) * (fa[0] - fb[0])) * s, (a[1] - b[1] + (kz - 1) * (fa[1] - fb[1])) * s];
    };
    const mcAt = (m, t) => { const d = mcD(m.sp.c, t, m.sp.tc), w = toW(m.yaw, d[0], d[1]); return [m.anchor[0] + w[0], m.anchor[1] + w[1]]; };   // a striker, from where they touch the ball
    const mcOff = (m, t) => { const d = mcD(m.sp.c, t, m.sp.ts, m.kx, m.kz, m.sp.fly); return toW(m.yaw, d[0], d[1]); };                                   // a receiver, from where they start
    const recvKey = (pose, k, fromPose, words) => /^(div|low)[lr]$/.test(pose) || pose === 'spread' || pose === 'punch' ? pose
      : pose === 'w' ? (k === 'h' && /high|claim|highest|above (his|her|their|the)? ?head|cross/i.test(words || '') ? 'high' : 'w') : pose === 'bask' || pose === 'kneel' ? (k === 'h' ? 'w' : k === 'p' || /roll/.test(fromPose || '') ? 'scoop' : 'bask') : 'recv';
    // looping clips (jog, side-step) are played by distance travelled along their own stride, so planted feet stay put
    // whatever the speed; off shifts the stride's phase (world units)
    const jog = (dist, off = 0) => JC('jog_forward', distT('jog_forward', (dist + off) / (MS * F())), 'run');
    // Pick the footwork clip whose direction is nearest the way they travel, and turn the body (by at most ~22°) so the
    // clip's own travel lines up with it exactly: the planted foot then never slides. Returns the pose and the body's facing.
    function shuffle(mv, dist, dx, dz, want, tau) {
      const trav = Math.atan2(dx, dz), rel = wrapA(trav - want), err = c => Math.abs(wrapA(rel - MC.clips[c].userData.dir));
      let best = MC.loco.reduce((b, c) => err(c) < err(b) ? c : b, MC.loco[0]);
      if (mv.cl && err(mv.cl) < err(best) + .14) best = mv.cl;   // hysteresis: no flicker on the boundary
      if (best !== mv.cl) { mv.prev = mv.cl; mv.pyaw = mv.yw; mv.cl = best; mv.sw = tau; }
      const m = dist / (MS * F()), yaw = trav - MC.clips[best].userData.dir; mv.yw = yaw;
      const L = [{c: best, t: distT(best, m), w: 1}];
      let y = yaw;
      if (mv.prev && tau - mv.sw < .2) { const w = smooth((tau - mv.sw) / .2); L[0].w = w; L.push({c: mv.prev, t: distT(mv.prev, m), w: 1 - w}); y = turn(mv.pyaw, yaw, w); }
      return {j: Object.assign(J('set'), {S: {L}}), yaw: y};
    }
    // Work out what every line of a step does, from where everyone is now. Returns a function of time 0..1.
    // Work out what every line of a step does, from where everyone is now. Returns a function of time 0..1.
    function plan(st) {
      for (const a of L.actors) if (a.gu) {   // motion capture: someone on the ground is planned from where they will stand up
        const g = a.gu, d = mcD(g.c, g.end, g.t0, g.kx, g.kz), w = toW(g.yaw, d[0], d[1]);
        Object.assign(a, {x: g.x + w[0], z: g.z + w[1], yaw: g.yaw, j: J(neutral(a)), pose: neutral(a)});
      }
      const tx = stepTexts(), was = new Map(L.actors.map(a => [a, {j: a.j, yaw: a.yaw, x: a.x, z: a.z, pose: a.pose, gu: a.gu}]));
      const MS = mentions(L.actors), sentences = tx.all.split(/(?<=[.!?;])\s+/);
      // the words about a line: its step's text, or for a line with no letter the sentences that name its player
      if (st.lab && !tx.m.size && tx.lines.length) {   // the steps are written without letters: pair them up in order
        if (!L.pair || L.pair.src !== tx.all) {
          L.pair = {src: tx.all, map: new Map()}; let ptr = 0;
          for (const s2 of L.seq.filter(x => x.lab && x.arrows.length)) {
            const r0 = s2.arrows.find(a => 'psh'.includes(a.k)) || s2.arrows[0], who = byWho(r0.who) || nearest(r0.x1, r0.y1, r0.k === 'g' ? 8 : 2.6, r0.k === 'g' ? q => q.isK : null) || nearest(r0.x1, r0.y1, 3);
            const names = who ? MS.filter(m => m.a === who || (who.lab && m.a.lab === who.lab)) : [];
            let k = tx.lines.findIndex((x, i) => i >= ptr && names.some(m => m.re.test(x)));
            if (k < 0) { for (let i = Math.min(ptr, tx.lines.length) - 1; i >= 0; i--) if (names.some(m => m.re.test(tx.lines[i]))) { k = i; break; } }
            if (k >= 0) { L.pair.map.set(s2.lab, tx.lines[k]); ptr = Math.max(ptr, k + 1); }
          }
        }
        tx.m = new Map(L.pair.map);
      }
      const textFor = acts => st.lab ? (tx.m.get(st.lab) || '') : sentences.filter(x => MS.some(m => acts.includes(m.a) && m.re.test(x))).join(' ');
      const log = {lab: st.lab, text: (st.lab ? tx.m.get(st.lab) || '' : '').trim() + (st.merged ? '(played with step ' + st.merged + ')' : ''), balls: [], moves: []};
      // 1. who plays or runs each line
      const items = st.arrows.map((r, n) => {
        const ball = 'psh'.includes(r.k);
        let a = byWho(r.who);
        if (!a) a = ball ? nearest(r.x1, r.y1, 2.6) : (nearest(r.x1, r.y1, r.k === 'g' ? 8 : 2.6, r.k === 'g' ? q => q.isK : null) || nearest(r.x1, r.y1, 2.6));
        if (!a && r.k === 'd' && L.owner && Math.hypot(L.owner.x - r.x1, L.owner.z - r.y1) < 4.5) a = L.owner;
        return {r, n, ball, a, deps: [], ph: 0};
      });
      // 2. order inside the step: a ball played from where an earlier line of the same step ends comes after it
      //    ("S1 passes to the GK; GK passes out to S2", "S3 dribbles in and shoots")
      for (const b of items) for (const c of items) if (c.n < b.n && b.ball && (c.ball || c.r.k === 'd' || c.r.k === 'r') && Math.hypot(b.r.x1 - c.r.x2, b.r.y1 - c.r.y2) < 2.6) b.deps.push(c);
      for (let k = 0; k < items.length; k++) for (const b of items) for (const c of b.deps) b.ph = Math.max(b.ph, c.ph + 1);
      const nph = Math.max(1, ...items.map(x => x.ph + 1));
      const ends = new Map();   // where each moving player is at the end of the step
      const moves = [], plans = [], busy = new Set();
      // 3. runs, dribbles and goalkeeper movements
      for (const it of items.filter(x => !x.ball)) {
        const a = it.a, r = it.r; if (!a) continue;
        const [cx, cz] = ctrl(r), dx = a.x - r.x1, dz = a.z - r.y1, Q = curve(a.x, a.z, cx + dx, cz + dz, r.x2, r.y2);
        let len = 0, px = a.x, pz = a.z; for (let k = 1; k <= 20; k++) { const [x, z] = Q(k / 20); len += Math.hypot(x - px, z - pz); px = x; pz = z; }
        const mvSaid = said(textFor([a]), L.actors), sprint = a.isK && r.k === 'g' && len > 2.5 && /sprint|accelerat|runs?\b|races?|gets? up (as )?quick/i.test(mvSaid.get(a) || '');
        const mv = {a, r, Q, len, ph: it.ph, it, run: !(a.isK && r.k === 'g') || sprint, said: mvSaid};
        it.mv = mv;
        moves.push(mv); ends.set(a, [r.x2, r.y2]); busy.add(a);
      }
      // 4. balls: who plays it, how, who it goes to and what they do with it
      let chainN = 0;
      for (const it of items.filter(x => x.ball).sort((x, y) => x.ph - y.ph)) {
        const r = it.r, prevBall = it.deps.map(d => d.pl).find(Boolean);
        let from = it.a || (prevBall && prevBall.to) || null;
        const sd0 = said(textFor(from ? [from] : L.actors), L.actors);
        if (!from) {   // nobody at the start of the line: the player the words say plays it, or whoever has the ball
          const verb = r.k === 's' ? /shoot|shot|finish|strike|fire|volley|drive/i : r.k === 'h' ? /bubble|cross|volley|chip|throw|serve|lob|kick/i : /pass|play|roll|feed|lay|serve|throw|ping/i;
          let best = 12; for (const [a, t] of sd0) { const d = Math.hypot(a.x - r.x1, a.z - r.y1); if (verb.test(t) && d < best) { best = d; from = a; } }
          if (!from && L.owner && Math.hypot(L.owner.x - r.x1, L.owner.z - r.y1) < 8) from = L.owner;
        }
        const geoTo = nearest(r.x2, r.y2, 3, a => a !== from);
        let sd = from ? said(textFor([from]), L.actors) : sd0;
        if (!st.lab && from && geoTo) { const both = sentences.filter(x => MS.some(m => m.a === from && m.re.test(x)) && MS.some(m => m.a === geoTo && m.re.test(x))).join(' '); if (both) sd = said(both, L.actors); }
        const [cx, cz] = ctrl(r), dep = it.deps.find(d => !d.ball && d.a === from);
        const sx = r.x1, sz = r.y1;
        const Q = curve(sx, sz, cx, cz, r.x2, r.y2), len = Math.hypot(r.x2 - sx, r.y2 - sz);
        const hmax = r.k === 'h' ? Math.min(4, Math.max(1.2, len * .16)) : 0;
        const chain = prevBall ? prevBall.chain : (dep && dep.ball ? 0 : chainN++);
        const pl = {r, from, Q, hmax, len, ph: it.ph, it, chain: Math.min(chain, 3)};
        it.pl = pl;
        // who it goes to: the player the words name ("to S3", "for the GK"), else whoever ends up where it arrives
        let to = null;
        const fromText = from ? (sd.get(from) || '') : '';
        for (const m of MS) { if (m.a === from) continue; const re = new RegExp('(to|for|into|finds|feeds|plays|serves|towards|at)\\s+(the\\s+)?' + m.re.source.replace(/^\(\^\|\[\^A-Za-z0-9\]\)/, '')); if (re.test(fromText)) { const e = ends.get(m.a) || [m.a.x, m.a.z]; if (Math.hypot(e[0] - r.x2, e[1] - r.y2) < 8) { to = m.a; break; } } }
        if (!to) { let db = 99; for (const a of L.actors) { if (a === from) continue; const e = ends.get(a) || [a.x, a.z], d = Math.hypot(e[0] - r.x2, e[1] - r.y2), lim = a.isK ? ({s: 6, h: 3.6, p: 2.2}[r.k]) : 2.2; if (d < lim && d < db) { db = d; to = a; } } }
        if (!to || !to.isK) for (const a of L.actors) {   // the words say a goalkeeper saves, catches or smothers it
          if (!a.isK || a === from) continue; const c = saveCue(sd.get(a)) || (/receiv|takes? (it|the ball)|controls?|collects?/i.test(sd.get(a) || '') ? 'feet' : null); if (!c || c === 'set') continue;
          const e = ends.get(a) || [a.x, a.z]; if (Math.hypot(e[0] - r.x2, e[1] - r.y2) < 10) { to = a; break; }
        }
        if (!to && r.k === 'p' && from) for (const a of L.actors) {
          if (!a.isK || a === from) continue; const e = ends.get(a) || [a.x, a.z]; if (Math.hypot(e[0] - r.x2, e[1] - r.y2) > 10) continue;
          const src = re => re.source.replace(/^\(\^\|\[\^A-Za-z0-9\]\)/, ''), Pm = MS.filter(m => m.a === from || (from.lab && m.a.lab === from.lab)), Km = MS.filter(m => m.a === a);
          const said2 = sentences.concat(st.lab ? [tx.m.get(st.lab) || ''] : []).join(' ');
          const both = Pm.some(pm => Km.some(km => [
            new RegExp(src(km.re) + '[^.;]{0,80}receiv[^.;]{0,30}from (the )?' + src(pm.re)),
            new RegExp('[Rr]eceiv[^.;]{0,30}from (the )?' + src(pm.re)),
            new RegExp(src(km.re) + '[^.;]{0,80}(passes|plays|gives it) back to (the )?' + src(pm.re)),
            new RegExp(src(pm.re) + ' (passes|plays|rolls|serves|feeds|gives)( it| the ball)? (in )?to (the )?' + src(km.re))].some(re => re.test(said2))));
          if (both) { to = a; break; }
        }
        if (!to && r.k !== 'p') {   // a shot or served ball with no one else near where it lands is the goalkeeper's
          let k = null, dk = 10; for (const a of L.actors) if (a.isK && a !== from) { const e = ends.get(a) || [a.x, a.z], d = Math.hypot(e[0] - r.x2, e[1] - r.y2); if (d < dk) { dk = d; k = a; } }
          if (k && !L.actors.some(a => !a.isK && a !== from && Math.hypot(a.x - r.x2, a.z - r.y2) < dk)) to = k;
        }
        pl.to = to;
        if (plans.some(q => q.ph === pl.ph && ((from && q.from === from) || (to && q.to === to) || /\bor\b|either/i.test(textFor(from ? [from] : L.actors))))) { log.balls.push({line: r.k, from: from ? from.lab : '?', plays: '', to: to ? to.lab : '', does: '(other option: not played)', cue: '', order: it.ph + 1}); it.pl = null; continue; }
        // the words say the goalkeeper moves for it ("recovers to S2 for a bubble"): they get there first
        if (to && to.isK && !moves.some(m => m.a === to)) {
          const kt = sd.get(to) || '', ex = to.x, ez = to.z, dd = Math.hypot(r.x2 - ex, r.y2 - ez);
          if (dd > 1.2 && /recover|drops?|steps?|shuffl|moves?|cross[- ]?steps?|gets? across|sets? (up|again)|comes? (out|off)|closes?|attacks?|reposition/i.test(kt)) {
            const ux = (sx - r.x2), uz = (sz - r.y2), ul = Math.hypot(ux, uz) || 1;
            let px = r.x2 + ux / ul * .6, pz = r.y2 + uz / ul * .6, cxs = (ex + px) / 2, czs = (ez + pz) / 2;
            // the diagram's own unlettered keeper line to that spot: use it here, and not again later
            const later = L.seq.find(x => x.i > st.i && !x.lab && x.arrows.length === 1 && x.arrows[0].k === 'g' && Math.hypot(x.arrows[0].x2 - px, x.arrows[0].y2 - pz) < 2.5 && (byWho(x.arrows[0].who) || nearest(x.arrows[0].x1, x.arrows[0].y1, 8, q => q.isK)) === to);
            if (later) { const g = later.arrows[0], [gx, gz] = ctrl(g); px = g.x2; pz = g.y2; cxs = gx + (ex - g.x1); czs = gz + (ez - g.y1); later.arrows = []; later.merged = st.lab || '(earlier)'; }
            const Q2 = curve(ex, ez, cxs, czs, px, pz), mv = {a: to, r: {k: 'g', x1: ex, y1: ez, x2: px, y2: pz}, Q: Q2, len: Math.hypot(px - ex, pz - ez), ph: it.ph, run: false, said: sd, synthetic: true};
            moves.push(mv); ends.set(to, [px, pz]); busy.add(to);
            log.moves.push({who: to.lab, line: 'g (from the words)', ends: '', order: it.ph + 1});
          }
        }
        if (from) {
          busy.add(from); pl.fromPose = playCue(sd.get(from), from.isK, r.k); pl.fromJ = J(pl.fromPose); pl.fromYaw = Math.atan2(r.x2 - sx, r.y2 - sz);
          pl.sv = new THREE.Vector3(sx, pl.fromPose === 'throw' ? 2.1 * F() / 1.3 : pl.fromPose === 'lob' ? .9 * F() / 1.3 : pl.fromPose === 'roll' ? .2 : .15, sz);
          const fe = ends.get(from) || [from.x, from.z];
          pl.approach = !dep && Math.hypot(fe[0] - sx, fe[1] - sz) > 1.6;   // runs to the ball first
          pl.carry = pl.approach && /dribbl|carr(y|ies)|runs? with|drives? (in|at|forward)|takes? (a |the )?touch/i.test(sd.get(from) || '');
          pl.spot = [sx - Math.sin(pl.fromYaw) * .42 * F(), sz - Math.cos(pl.fromYaw) * .42 * F()];
          if (pl.fromPose === 'throw' || pl.fromPose === 'lob' || pl.fromPose === 'roll') pl.spot = [sx, sz];
          const key = pl.fromPose === 'kick' && from.isK && /volley|drop[- ]?kick|punt/i.test(sd.get(from) || '') ? 'drop' : pl.fromPose, sp = MC && ACTS[key];
          if (sp) {   // a motion-capture strike or throw
            const yaw = pl.fromYaw, fw = [Math.sin(yaw), Math.cos(yaw)], save = {x: from.x, z: from.z, yaw: from.yaw, j: from.j}, s0 = MSF();
            Object.assign(from, {x: 0, z: 0, yaw, j: JC(sp.c, sp.tc)}); apply(from);
            const toe = sp.foot ? bonePos(from, sp.foot + 'ToeBase') : null, hand = sp.hand ? bonePos(from, sp.hand + 'HandMiddle1') : null;
            Object.assign(from, save); apply(from);
            pl.mcF = {sp, yaw, ts: sp.ts};
            if (sp.hand) {
              // held in the hands (throws, rolls, drop kicks): the player starts the clip where they stand and lets go where the clip does
              const d = mcD(sp.c, sp.ts, sp.tc), w = toW(yaw, d[0], d[1]); pl.mcF.anchor = [fe[0] - w[0], fe[1] - w[1]];
              const c = sp.foot ? toe : hand; pl.sv = new THREE.Vector3(pl.mcF.anchor[0] + c.x + (sp.foot ? fw[0] * .12 : 0), Math.max(.15, c.y), pl.mcF.anchor[1] + c.z + (sp.foot ? fw[1] * .12 : 0));
              pl.spot = fe.slice(); pl.approach = false; pl.path = null;
            } else {
              // on the ground: the kicking foot meets the ball at the start of the line
              pl.mcF.anchor = [sx - toe.x - fw[0] * .12, sz - toe.z - fw[1] * .12];
              const P = mcAt(pl.mcF, sp.ts); pl.spot = P;
              const quick = dep || /one[- ]touch|first[- ]time|takes? a touch and|touch and (shoot|strike|finish|shot)|half[- ]volley|on the turn/i.test(sd.get(from) || '');
              if (quick && sp.run) { pl.mcF.ts = .5; }   // a strike straight after a touch: no run-up of its own
              if (sp.run && !quick) {
                // a strike with a run-up: jog in (backing off first if there is no room) and hand over to the strike mid-stride
                // the run comes in along the clip's own line of approach (a strike's run-up is angled), so the hand-over is seamless
                const rv = mcD(sp.c, sp.ts + .05, sp.ts - .05), dirW = yaw + Math.atan2(rv[0], rv[1]), dw = [Math.sin(dirW), Math.cos(dirW)];
                const RUN = 1.2, S0 = [P[0] - dw[0] * RUN, P[1] - dw[1] * RUN], along = (P[0] - fe[0]) * dw[0] + (P[1] - fe[1]) * dw[1];
                const r0 = timeD(sp.c, sp.ts + .05) - timeD(sp.c, sp.ts - .05), vEnd = Math.max(2.5, r0 / .1 * s0);
                const path = [];
                // close in front of their run-up spot: step back to it first; further away: run straight in
                const dS = Math.hypot(fe[0] - S0[0], fe[1] - S0[1]), dP = Math.hypot(P[0] - fe[0], P[1] - fe[1]) || 1;
                const lined = along >= RUN * .6 && along / dP > .5;   // behind the run-up, roughly in line with it: run straight in
                if (!lined) path.push({k: dS < 3.5 ? 'back' : 'walk', a: fe.slice(), b: S0});   // step back, or jog round, to the run-up spot first
                const a = path.length ? S0 : fe.slice(); path.push({k: 'run', a, b: P});
                for (const sg of path) {
                  sg.len = Math.hypot(sg.b[0] - sg.a[0], sg.b[1] - sg.a[1]);
                  if (sg.k === 'back') sg.T = Math.max(.35, 1.5 * sg.len / 3.2);
                  else if (sg.k === 'walk') sg.T = Math.max(.4, 1.5 * sg.len / 4);
                  else { sg.v = vEnd; sg.acc = 6; const ta = vEnd / 6, da = vEnd * ta / 2; sg.T = sg.len > da ? ta + (sg.len - da) / vEnd : Math.sqrt(2 * sg.len / 6); }   // speed up, then hold the strike's own pace
                }
                const run = path[path.length - 1], cyc = MC.clips.jog_forward.userData.cyc;
                run.off = ((timeD('jog_forward', MC.match.kick || 0) - run.len / s0) % cyc + cyc) % cyc * s0;   // the jog's phase lands on the strike's first stride
                pl.path = path; pl.approach = true;
              } else {
                pl.path = null; pl.approach = !quick && Math.hypot(fe[0] - P[0], fe[1] - P[1]) > 1.4;
                if (pl.approach) pl.path = [{k: 'walk', a: fe.slice(), b: P}].map(sg => Object.assign(sg, {len: Math.hypot(sg.b[0] - sg.a[0], sg.b[1] - sg.a[1])})).map(sg => Object.assign(sg, {T: Math.max(.4, 1.6 * sg.len / 3.5)}));
                else {   // close to the ball (or just touched it): start where they stand; the foot meets the ball where it lands
                  const d = mcD(sp.c, pl.mcF.ts, sp.tc), w = toW(yaw, d[0], d[1]);
                  pl.mcF.anchor = [fe[0] - w[0], fe[1] - w[1]]; pl.spot = fe.slice();
                  pl.sv = new THREE.Vector3(pl.mcF.anchor[0] + toe.x + fw[0] * .12, .15, pl.mcF.anchor[1] + toe.z + fw[1] * .12);
                  if (dep || quick) { const pc = dep && prevBall && prevBall.catchAt; pl.svFrom = pc ? [pc.x, pc.z] : [sx, sz]; }   // the touch rolls it into the strike
                }
              }
            }
            if (L.dry && !L.dry.has(from) && !dep && !moves.some(m => m.a === from) && sp.run && pl.path) { const sg = pl.path[0], h = sg.k === 'run' ? sg.a : sg.b, rs = pl.path[pl.path.length - 1]; L.homeFix.set(from, {x: h[0], z: h[1], yaw: Math.atan2(rs.b[0] - rs.a[0], rs.b[1] - rs.a[1])}); }
          }
        }
        if (to) {
          busy.add(to);
          const e = ends.get(to) || [to.x, to.z];
          pl.toYaw = Math.atan2(sx - e[0], sz - e[1]);
          if (to.isK) {
            const rx = r.x2 - e[0], rz = r.y2 - e[1], lx = rx * Math.cos(pl.toYaw) - rz * Math.sin(pl.toYaw), lat = Math.abs(lx), side = lx > 0 ? 'l' : 'r', d = Math.hypot(rx, rz) || 1;
            const fromWords = from ? (sd.get(from) || '') : '';
            let cue = saveCue(sd.get(to));
            if (!cue || cue === 'auto' || cue === 'set') {   // the server's words can say what the goalkeeper does: "S1 low dive towards cone"
              const c2 = saveCue(fromWords.replace(/\b(serves?|plays?|passes?|strikes?|shoots?|hits?|drives?|kicks?)\b/gi, ''));
              if (c2 && c2 !== 'auto' && c2 !== 'set') cue = c2;
            }
            if (!cue || cue === 'auto' || cue === 'set') {   // or a sentence elsewhere in the steps that names both of them
              const idx = st.i, pool = [];
              tx.m.forEach((v, k) => { const j = L.seq.findIndex(x => x.lab === k); pool.push([Math.abs(j - idx) + (j > idx ? .5 : 0), v]); });
              if (!st.lab) sentences.forEach(v => pool.push([5, v]));
              pool.sort((x, y) => x[0] - y[0]);
              for (const [, v] of pool) {
                if (!(from && MS.some(m => (m.a === from || (from.lab && m.a.lab === from.lab)) && m.re.test(v)) && MS.some(m => m.a === to && m.re.test(v)))) continue;
                const c3 = saveCue(v); if (c3 && c3 !== 'auto' && c3 !== 'set') { cue = c3; break; }
              }
            }
            const ballWords = (fromWords + ' ' + (sd.get(to) || '')).replace(/\bfrom (the )?(near |far |back |front )?(post|corner)/gi, '');
            if ((!cue || cue === 'auto' || cue === 'set' || cue === 'tip') && r.k !== 'p') {   // where the ball goes: corners, posts and low drives are dived for
              if (/top corner|top bins|high to|over (his|her|their|the) head/i.test(ballWords)) cue = 'div';
              else if (/corner|\bpost\b|post area|low[, ]+(driven )?(shot|drive|ball)|along the ground|skidding/i.test(ballWords)) cue = 'low';
            }
            if (!cue && r.k === 'p' && /serv(es|ice)|feeds? .{0,20}hands|to (his|her|their|the gk'?s) hands/i.test(fromWords)) cue = 'bask';   // a service to a goalkeeper is caught
            const wide = r.k === 'h' ? lat > 1.8 : lat > 1.4, byHand = /roll|lob|throw/.test(pl.fromPose || '');
            pl.toPose = cue === 'punch' ? 'punch' : cue === 'spread' ? 'spread' : cue === 'kneel' ? 'kneel' : cue === 'div' ? 'div' + side
              : cue === 'low' ? 'low' + side : cue === 'w' ? 'w' : cue === 'bask' ? 'bask'
              : cue === 'tip' ? (wide ? (r.k === 'h' ? 'div' : 'low') + side : (r.k === 'h' ? 'punch' : 'bask'))
              : r.k === 'h' ? (wide ? 'div' + side : 'w') : r.k === 's' ? (wide ? 'low' + side : 'bask')
              : cue === 'auto' || byHand ? (wide ? 'low' + side : 'bask') : 'stand';   // a pass to feet is taken on the feet
            pl.cue = cue || '';
            if (/^(div|low)[lr]$/.test(pl.toPose)) {
              // A save dive: square to the shooter, sideways across the goal towards the side the ball is going.
              // Which side comes from where the ball goes ACROSS the goal (left or right of the keeper), not from
              // the end of the line, which is often behind the keeper at the post.
              const lxAx = Math.cos(pl.toYaw), lzAx = -Math.sin(pl.toYaw);   // the keeper's own left, on the grass
              const across = Math.abs(rx) > .3 ? Math.sign(rx) * lxAx : lx;  // the goal line runs along x
              pl.toPose = pl.toPose.slice(0, -1) + (across > 0 ? 'l' : 'r');
              pl.diveAx = across > 0 ? [lxAx, lzAx] : [-lxAx, -lzAx];
            }
            const reach = /^(div|low)/.test(pl.toPose) ? Math.max(0, d - .9 * F()) : pl.toPose === 'spread' || pl.toPose === 'kneel' ? Math.min(2.5, d * .7) : pl.toPose === 'stand' ? Math.max(0, d - .5) : Math.min(1.2, d * .6);
            pl.off = [rx / d * reach, rz / d * reach];
            if (pl.diveAx) { const k = (/^div/.test(pl.toPose) ? .7 : .4) * F(); pl.off = [pl.diveAx[0] * k, pl.diveAx[1] * k]; }   // a dive pushes off sideways, not back to the post
            if (pl.toPose !== 'stand') {
              const save = {x: to.x, z: to.z, yaw: to.yaw, j: to.j};
            void 0;
              Object.assign(to, {x: e[0] + pl.off[0], z: e[1] + pl.off[1], yaw: pl.toYaw, j: J(pl.toPose)}); apply(to);
              pl.catchAt = hands(to);
              if (pl.diveAx) { pl.catchAt.x += pl.diveAx[0] * .16; pl.catchAt.z += pl.diveAx[1] * .16; pl.catchAt.y = Math.max(.16, pl.catchAt.y); }
              Object.assign(to, save); apply(to);
            }
          } else { pl.toPose = 'stand'; pl.off = [0, 0]; }
          pl.toJ = J(pl.toPose);
          const spR = MC && ACTS[recvKey(pl.toPose, r.k, pl.fromPose, (from ? sd.get(from) || '' : '') + ' ' + (sd.get(to) || ''))];
          if (spR) {   // motion capture: the clip's own dive, catch or touch, timed to the ball
            const rmv = moves.find(q => q.a === to && q.run), yaw = rmv ? Math.atan2(rmv.r.x2 - rmv.r.x1, rmv.r.y2 - rmv.r.y1) : pl.toYaw, m = {sp: spR, kx: 1, kz: spR.kz != null ? spR.kz : 1, yaw}, save = {x: to.x, z: to.z, yaw: to.yaw, j: to.j};
            const at = t => { const o = mcOff(m, t); Object.assign(to, {x: e[0] + o[0], z: e[1] + o[1], yaw, j: JC(spR.c, t)}); apply(to); };
            const latAx = [Math.cos(yaw), -Math.sin(yaw)], lat = (r.x2 - e[0]) * latAx[0] + (r.y2 - e[1]) * latAx[1];
            if (spR.fit) {   // stretch or shorten the dive so the hands get to the ball
              at(spR.tc); const h = hands(to), hl = (h.x - e[0]) * latAx[0] + (h.z - e[1]) * latAx[1], fl = mcD(spR.c, spR.tc, spR.ts, 2, 1, spR.fly)[0] - mcD(spR.c, spR.tc, spR.ts, 1, 1, spR.fly)[0];
              if (Math.abs(fl) > .05) m.kx = Math.max(.35, Math.min(1.35, 1 + (lat - hl) / fl));
            }
            at(spR.tc);
            if (spR.foot) { const v = bonePos(to, spR.foot + 'ToeBase'); v.x += Math.sin(yaw) * .14; v.z += Math.cos(yaw) * .14; v.y = .15; pl.catchAt = v; }
            else { pl.catchAt = hands(to); pl.catchAt.y = Math.max(.15, pl.catchAt.y); }
            pl.off = mcOff(m, spR.th); pl.mc = m; pl.diveAx = null;
            Object.assign(to, save); apply(to);
          }
          ends.set(to, [e[0] + pl.off[0], e[1] + pl.off[1]]);
        }
        plans.push(pl);
        log.balls.push({line: r.k, from: from ? from.lab : '?', plays: pl.fromPose || '', to: to ? to.lab : '', does: pl.toPose || '', cue: pl.cue || '', order: it.ph + 1});
      }
      // a goalkeeper moving with no ball to them ends in the pose their words give (spreads, sets…)
      for (const mv of moves) {
        if (mv.synthetic) continue;
        if (mv.a.isK && !plans.some(p => p.to === mv.a)) { const c = saveCue(mv.said.get(mv.a)); if (c === 'spread' || c === 'kneel') mv.endPose = c; }
        log.moves.push({who: mv.a.lab, line: mv.r.k, ends: mv.endPose || '', order: mv.ph + 1});
      }
      if (MC) {   // bodies never overlap: a run that would end inside someone stops just short of them
        const gap = 1.05 * F() / 1.3;
        for (const mv of moves) {
          if (mv.a.isK || mv.synthetic) continue;
          const others = L.actors.filter(o => o !== mv.a).map(o => ends.get(o) || [o.x, o.z]), Q0 = mv.Q, bad = k => { const q = Q0(k); return others.some(o => Math.hypot(q[0] - o[0], q[1] - o[1]) < gap); };
          if (!bad(1)) continue;
          let lo = 0, hi = 1; for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2; if (bad(m)) hi = m; else lo = m; }
          const k = Math.max(.05, lo); mv.Q = t => Q0(t * k); mv.len *= k; ends.set(mv.a, Q0(k));
        }
      }
      if (L.dry) { for (const mv of moves) L.dry.add(mv.a); for (const p of plans) { if (p.from) L.dry.add(p.from); if (p.to) L.dry.add(p.to); } }
      L.lastLog = log;
      const relax = L.actors.filter(a => !busy.has(a) && ACT[a.pose]);
      const last = plans.slice().sort((x, y) => y.ph - x.ph)[0];
      const ease = t => t < .5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      // ---- timing, in seconds at normal speed ----
      // runs ~5 yd/s, dribbles ~4, a goalkeeper's shuffle ~3; passes ~10, shots ~17, served and crossed balls ~9,
      // rolls and underarm serves ~7, throws ~12. A strike takes 0.3 s to wind up.
      const BV = {pass: 10, kick: 17, throw: 12, roll: 7, lob: 7};
      const GROUND = /^(low|div|spread|kneel)/;
      for (const mv of moves) { mv.dur = Math.max(.5, mv.len / (mv.run ? (mv.r.k === 'd' ? (MC ? 3.6 : 4) : (MC ? 4.3 : 5)) : 3)); mv.start = mv.start || 0; mv.up = !MC && GROUND.test(was.get(mv.a).pose || '') ? .45 : 0; mv.dur += mv.up; }
      for (const p of plans) {
        p.start = p.start || 0;
        const v = p.r.k === 'h' ? (p.fromPose === 'throw' ? 12 : p.fromPose === 'lob' ? 7 : 9) : p.r.k === 's' ? 17 : (BV[p.fromPose] || 10);
        p.tf = Math.max(.4, p.len / v); p.tw = p.mcF ? p.mcF.sp.tc - p.mcF.ts : p.from ? .3 : 0;
        if (p.mc) { const sp = p.mc.sp; p.mc.spd = Math.max(1, Math.min(1.7, (sp.tc - sp.ts) / (p.tf + .1))); }
        p.ta = p.path ? p.path.reduce((t, sg) => t + sg.T, 0) : p.from && p.approach ? Math.hypot(p.spot[0] - p.from.x, p.spot[1] - p.from.z) / 5 : 0;
        p.dur = p.ta + p.tw + p.tf;
      }
      const ofItem = it => it.mv || it.pl;
      const order = () => { for (let k = 0; k < items.length; k++) for (const it of items) { const o = ofItem(it); if (!o) continue; o.start = Math.max(o.start || 0, ...it.deps.map(d => ofItem(d)).filter(Boolean).map(d => (d.start || 0) + d.dur + (d.tf ? .2 : 0))); } };   // a received ball is controlled for a moment before it is played on
      order();
      for (const mv of moves) {   // "GK rolls the ball to S1, then accelerates around the mannequin"
        const p = plans.find(q => q.from === mv.a && !mv.synthetic);
        if (p && Math.hypot(mv.r.x1 - p.r.x1, mv.r.y1 - p.r.y1) < 3 && Math.hypot(mv.r.x2 - p.r.x1, mv.r.y2 - p.r.y1) > 1) mv.start = Math.max(mv.start, p.start + p.ta + p.tw + .15);
      }
      for (const mv of moves) {   // a goalkeeper closing down to smother or block arrives with the attacker's dribble or run
        if (!mv.endPose) continue;
        const att = moves.filter(m => m !== mv && !m.a.isK && (m.r.k === 'd' || m.r.k === 'r'));
        const sp = MC && ACTS[mv.endPose];
        if (att.length) { const e = Math.max(...att.map(m => m.start + m.dur)); mv.start = Math.max(mv.start, e - mv.dur - (sp ? sp.tc - sp.ts : 0)); }
      }
      for (const p of plans) {
        const mv = p.to && moves.find(m => m.a === p.to);
        if (!mv) continue;
        if (!mv.run) {   // a goalkeeper moving for the ball is set just before it arrives
          const arrive = Math.max(p.start + p.dur, mv.start + mv.dur + (p.mc ? (p.mc.sp.tc - p.mc.sp.ts) / p.mc.spd : .15)); p.start = arrive - p.dur;   // motion capture: set when the dive or catch starts
        } else {         // a runner arrives with the ball
          const T = Math.max(mv.start + mv.dur, p.start + p.dur); mv.start = T - mv.dur; p.start = T - p.dur;
        }
      }
      order();
      // motion capture: anyone still on the ground from the last step gets up first, and the step waits for them
      const ups = MC ? L.actors.filter(a => was.get(a).gu) : [];
      const pre = Math.max(0, ...ups.map(a => { const g = was.get(a).gu; return (g.end - g.t0) / 1.25; }));
      if (pre) { for (const mv of moves) mv.start += pre; for (const p of plans) p.start += pre; }
      const idle = L.actors.filter(a => !busy.has(a) && !relax.includes(a) && !ups.includes(a));
      const after = p => Math.max(p.mc ? p.start + p.dur + Math.max((p.mc.sp.th - p.mc.sp.tc) / p.mc.spd, p.toPose === 'punch' ? 1.4 : 0) : p.start + p.dur + .15, p.mcF ? p.start + p.ta + p.tw + p.mcF.sp.th - p.mcF.sp.tc : 0);
      const total = Math.max(.6, pre, ...moves.map(m => m.start + m.dur + (MC && m.endPose && ACTS[m.endPose] ? ACTS[m.endPose].th - ACTS[m.endPose].ts : 0)), ...plans.map(after));
      const loc = (tau, o) => clamp((tau - o.start) / o.dur);
      plans.forEach((p, k) => { if (log.balls[k]) log.balls[k].time = [p.start, p.start + p.ta + p.tw, p.start + p.dur].map(v => +v.toFixed(2)); });
      moves.forEach((m, k) => { if (log.moves[k]) log.moves[k].time = [m.start, m.start + m.dur].map(v => +v.toFixed(2)); });
      log.total = +total.toFixed(2);
      hideBalls();
      const f = t => {
        const tau = t * total;
        L.clock = (L.T0 || 0) + tau;
        for (const a of relax) { if (tau < pre && ups.includes(a)) continue; const w = smooth(clamp(tau / .4)); a.j = mix(was.get(a).j, J(neutral(a)), w); if (t >= 1) a.pose = neutral(a); apply(a); }
        for (const a of ups) {   // getting up from the ground, as the clip does it
          const g = was.get(a).gu; if (tau >= pre && a.gu === g) a.gu = null;
          if (tau >= pre && busy.has(a)) continue;
          const tt = Math.min(g.end, g.t0 + tau * 1.25), d = mcD(g.c, tt, g.t0, g.kx, g.kz), w = toW(g.yaw, d[0], d[1]);
          a.x = g.x + w[0]; a.z = g.z + w[1]; a.yaw = g.yaw;
          a.j = mix(JC(g.c, tt), J(neutral(a)), smooth(clamp((tt - g.end + .3) / .3))); if (tt >= g.end - .15) a.pose = neutral(a);
          apply(a);
        }
        for (const a of idle) apply(a);
        for (const a of busy) if (!ups.includes(a)) apply(a);   // players waiting for their part keep breathing, not frozen
        for (const mv of moves) {
          if (tau < mv.start) continue;
          if (mv.up && tau < mv.start + mv.up) {   // getting up from the ground before moving
            const a = mv.a, w = smooth(clamp((tau - mv.start) / mv.up)); a.j = mix(was.get(a).j, J('set'), w); a.pose = w > .5 ? 'set' : a.pose; apply(a); continue;
          }
          const lt = mv.up ? clamp((tau - mv.start - mv.up) / (mv.dur - mv.up)) : loc(tau, mv);
          const a = mv.a, e = ease(lt), [x, z] = mv.Q(e), w0 = mv.j0 || (mv.j0 = mv.up ? J('set') : a.j);
          a.x = x; a.z = z;
          if (mv.run) {
            const [x2, z2] = mv.Q(Math.min(1, e + .03)); if (Math.hypot(x2 - x, z2 - z) > 1e-4) a.yaw = turn(a.yaw, Math.atan2(x2 - x, z2 - z), lt < .15 ? .35 : 1);
            const phase = mv.len * e / (1.05 * F() / 1.3) * Math.PI, stride = MC ? jog(mv.len * e) : mix(J('run'), J('run', true), .5 + .5 * Math.sin(phase));
            const inw = smooth(clamp(MC ? (tau - mv.start) / .3 : lt / .12)), outw = smooth(clamp(MC ? (mv.start + mv.dur - tau) / .25 : (1 - lt) / .14));
            a.j = mix(lt < .5 ? w0 : J('stand'), stride, lt < .5 ? inw : outw); a.bob = MC ? 0 : .05 * F() * Math.abs(Math.sin(phase)) * Math.min(inw, outw);
            a.pose = lt < 1 ? 'run' : 'stand'; if (lt >= 1) { a.j = J('stand'); a.bob = 0; }
          } else if (MC) {   // a goalkeeper's footwork: side-steps, or jogs forwards or back, and set again on arrival
            const [x2, z2] = mv.Q(Math.min(1, e + .02)), [x0, z0] = mv.Q(Math.max(0, e - .02));
            if (mv.dir == null || Math.hypot(x2 - x0, z2 - z0) > 1e-3) mv.dir = [x2 - x0, z2 - z0];
            if (mv.y0 == null) mv.y0 = a.yaw;
            // where they want to face: the ball's source if it comes to them, else the play
            const kp = plans.find(q => q.to === a); let want = kp ? kp.toYaw : null;
            if (want == null) { let tg = L.owner && !L.owner.isK ? L.owner : null, db = 1e9; if (!tg) for (const o of L.actors) if (!o.isK) { const d = Math.hypot(o.x - a.x, o.z - a.z); if (d < db) { db = d; tg = o; } } want = tg ? Math.atan2(tg.x - a.x, tg.z - a.z) : mv.y0; }
            const sh = shuffle(mv, mv.len * e, mv.dir[0], mv.dir[1], want, tau), win = smooth(clamp((tau - mv.start) / .3)), wout = smooth(clamp((tau - (mv.start + mv.dur - .25)) / .25));
            a.j = mix(mix(w0, sh.j, win), J('set'), wout); a.yaw = turn(turn(mv.y0, sh.yaw, win), want, wout); a.pose = 'set';
            const sp = mv.endPose && ACTS[mv.endPose];
            if (sp) {   // ends in a spread or block, timed to when they get there
              const tt = sp.ts + (tau - (mv.start + mv.dur));   // the block starts as they arrive
              if (tt > sp.ts) {
                if (mv.ayaw == null) mv.ayaw = a.yaw;
                const t2 = Math.min(tt, sp.th), w = smooth(clamp((t2 - sp.ts) / .15)), m = {sp, kx: .45, kz: sp.kz != null ? sp.kz : 1, yaw: mv.ayaw}, o = mcOff(m, t2);
                a.x += o[0]; a.z += o[1]; a.yaw = mv.ayaw; a.j = mix(a.j, JC(sp.c, t2), w); if (w > .5) a.pose = mv.endPose;
                // a smother wins the ball: from the touch on, the attacker's ball is in the goalkeeper's hands
                const dr = moves.find(q => q.r.k === 'd' && !q.a.isK);
                if (dr && tt >= sp.tc) { if (!mv.won) mv.won = {from: L.balls[0].position.clone(), t: tau}; mv.wonBall = true; }
                if (sp.gu && tt >= sp.th - 1e-3) a.gu = {c: sp.c, t0: sp.th, end: sp.end, kx: 1, kz: 1, yaw: m.yaw, x: a.x, z: a.z};
              }
            } else if (mv.endPose) { const w = smooth(clamp((lt - .6) / .4)); a.j = mix(a.j, J(mv.endPose), w); if (w > .5) a.pose = mv.endPose; }
          } else {
            const phase = mv.len * e / .55 * Math.PI;   // a goalkeeper shuffles: stays set, with small quick steps
            a.j = mix(w0, J('set'), smooth(clamp(lt / .2))); a.bob = .03 * F() * Math.abs(Math.sin(phase)) * (lt < 1 ? 1 : 0); a.pose = 'set';
            if (mv.endPose) { const w = smooth(clamp((lt - .6) / .4)); a.j = mix(a.j, J(mv.endPose), w); if (w > .5) a.pose = mv.endPose; a.bob *= 1 - w; }
          }
          if (a.isK && !plans.some(p => p.to === a) && lt > .6 && !MC) {   // a goalkeeper finishes a move facing the play
            const others = L.actors.filter(o => !o.isK); let tg = L.owner && !L.owner.isK ? L.owner : null, db = 1e9;
            if (!tg) for (const o of others) { const d = Math.hypot(o.x - a.x, o.z - a.z); if (d < db) { db = d; tg = o; } }
            if (tg) { a.yaw = turn(a.yaw, Math.atan2(tg.x - a.x, tg.z - a.z), smooth(clamp((lt - .6) / .4))); if (lt >= 1 && mv.run) { a.j = J('set'); a.pose = 'set'; } else if (mv.run) a.j = mix(a.j, J('set'), smooth(clamp((lt - .85) / .15))); }
          }
          apply(a);
          if (mv.r.k === 'd' && !moves.some(q => q.wonBall)) putBall(0, feet(a, a.yaw));
        }
        for (const mv of moves) if (mv.wonBall) putBall(0, mv.won.from.clone().lerp(hands(mv.a), t >= 1 ? 1 : smooth(clamp((tau - mv.won.t) / .15))));   // gathered in, not teleported
        for (const p of plans) {
          if (tau < p.start) continue;
          const lt = loc(tau, p), A = p.ta / p.dur, Wd = p.tw / p.dur, rel = p.start + p.ta + p.tw, arrive = p.start + p.dur;
          const sF = p.mcF && p.mcF.sp;
          if (p.from) {
            const a = p.from;
            if (p.j0 == null) p.j0 = {j: a.j, yaw: a.yaw, x: a.x, z: a.z};
            const runYaw = Math.atan2(p.spot[0] - p.j0.x, p.spot[1] - p.j0.z);
            if (p.path && tau < p.start + p.ta) {   // motion capture: back off and / or jog in, feet locked to the ground
              let t0 = p.start, sg = p.path[0], k = 0;
              for (const g of p.path) { sg = g; k = (tau - t0) / g.T; if (k <= 1) break; t0 += g.T; }
              k = clamp(k);
              const el = k * sg.T, ta = sg.v ? sg.v / sg.acc : 0;
              const e = sg.k === 'back' || sg.k === 'walk' ? smooth(k) : sg.v ? Math.min(1, (el < ta ? sg.acc * el * el / 2 : sg.v * ta / 2 + sg.v * (el - ta)) / (sg.len || 1)) : k * k, d = sg.len * e;
              a.x = sg.a[0] + (sg.b[0] - sg.a[0]) * e; a.z = sg.a[1] + (sg.b[1] - sg.a[1]) * e;
              const dir = Math.atan2(sg.b[0] - sg.a[0], sg.b[1] - sg.a[1]);
              let pose;
              if (sg.k === 'back') { pose = JC('jog_backward', distT('jog_backward', d / (MSF())), 'run'); a.yaw = turn(p.j0.yaw, Math.atan2(sg.a[0] - sg.b[0], sg.a[1] - sg.b[1]), smooth(clamp((tau - p.start) / .3))); }
              else if (sg.k === 'walk') { pose = jog(d); a.yaw = turn(p.j0.yaw, dir, smooth(clamp((tau - t0) / .3))); }
              else { pose = jog(d, sg.off || 0); const y0 = sg === p.path[0] ? p.j0.yaw : (sg.y0 != null ? sg.y0 : (sg.y0 = a.yaw)); a.yaw = turn(y0, sg.len > .3 ? dir : p.fromYaw, smooth(clamp((tau - t0) / .25))); }
              const w = smooth(clamp((tau - t0) / .22)), from0 = sg === p.path[0] ? p.j0.j : (sg.j0 || (sg.j0 = a.j));
              a.j = mix(from0, pose, w); a.pose = 'run'; apply(a);
            } else if (!p.path && A && lt < A) {   // run to the ball (jointed figures)
              const k = ease(lt / A), dist = Math.hypot(p.spot[0] - p.j0.x, p.spot[1] - p.j0.z) * k; a.x = p.j0.x + (p.spot[0] - p.j0.x) * k; a.z = p.j0.z + (p.spot[1] - p.j0.z) * k;
              a.yaw = turn(p.j0.yaw, runYaw, smooth(clamp(lt / (A * .3))));
              const phs = dist / (1.05 * F() / 1.3) * Math.PI;
              a.j = mix(p.j0.j, MC ? jog(dist) : mix(J('run'), J('run', true), .5 + .5 * Math.sin(phs)), smooth(clamp(lt / .08))); a.pose = 'run'; apply(a);
            } else if (sF) {   // motion capture: the clip's own wind-up, strike or throw and follow-through
              const ts = p.mcF.ts, tt = Math.min(sF.th, sF.tc + (tau - rel)), P = mcAt(p.mcF, tt);
              if (p.path) {   // arrived at speed on the clip's own stride: carry straight on into it
                // the jog keeps striding (locked to the ground it covers) while the strike blends in
                const run = p.path[p.path.length - 1], P0 = mcAt(p.mcF, ts), jr = jog(run.len + Math.hypot(P[0] - P0[0], P[1] - P0[1]), run.off || 0);
                a.x = P[0]; a.z = P[1]; a.j = mix(jr, JC(sF.c, tt), smooth(clamp((tt - ts) / .18))); a.yaw = turn(a.yaw, p.fromYaw, smooth(clamp((tt - ts) / .2)));
              } else {
                const w = smooth(clamp((tt - ts) / .2)), k = smooth(clamp((tt - ts) / .3));
                a.x = p.j0.x + (P[0] - p.j0.x) * k; a.z = p.j0.z + (P[1] - p.j0.z) * k;
                a.j = mix(p.j0.j, JC(sF.c, tt), w); a.yaw = turn(p.j0.yaw, p.fromYaw, w);
              }
              a.pose = p.fromPose; apply(a);
            } else {
              if (A) { a.x = p.spot[0]; a.z = p.spot[1]; }
              const w = smooth(clamp((lt - A) / Math.max(.01, Wd))), j1 = A ? J('run') : p.j0.j;
              a.j = mix(j1, p.fromJ, w); a.yaw = turn(A ? runYaw : p.j0.yaw, p.fromYaw, w); a.pose = p.fromPose; apply(a);
            }
          }
          // the player the ball goes to gets ready from the start of the step, and plays it when it arrives
          if (p.to) {
            const a = p.to, mv = moves.find(m => m.a === a), lead = /^(div|low)/.test(p.toPose) ? .45 : .35;
            if (p.b0 == null) p.b0 = {x: a.x, z: a.z, yaw: a.yaw, j: a.j};
            if (!mv) { a.x = p.b0.x; a.z = p.b0.z; }
            // a runner keeps facing where they run (their feet are planted along it); anyone else turns to the ball's source
            if (!mv) a.yaw = turn(p.b0.yaw, p.toYaw, smooth(clamp((tau - p.start) / .5)));
            else if (!mv.run && tau >= mv.start + mv.dur) a.yaw = p.toYaw;
            const base = mv ? a.j : p.b0.j;
            if (p.mc) {
              const m = p.mc, sp = m.sp, tt = sp.tc + (tau - arrive) * m.spd;
              a.j = base;
              if (tt > sp.ts) {
                const t2 = Math.min(tt, sp.th), w = smooth(clamp((t2 - sp.ts) / .15)), o = mcOff(m, t2);
                a.x += o[0]; a.z += o[1]; if (!(mv && mv.run)) a.yaw = turn(a.yaw, m.yaw, w);
                a.j = mix(base, JC(sp.c, t2), w); if (w > .5) a.pose = p.toPose;
                if (sp.gu && tt >= sp.th - 1e-3) a.gu = {c: sp.c, t0: sp.th, end: sp.end, kx: 1, kz: 1, yaw: m.yaw, x: a.x, z: a.z};
              }
              apply(a);
            } else if (tau >= rel) {
              const w = smooth(clamp((tau - (arrive - lead)) / (lead - .05)));
              a.x += p.off[0] * w; a.z += p.off[1] * w;
              if (p.diveAx) { const side = p.toPose.slice(-1), pj = J('push' + side); a.j = w < .4 ? mix(base, pj, smooth(w / .4)) : mix(pj, p.toJ, smooth((w - .4) / .6)); }
              else a.j = mix(base, p.toJ, w);
              if (w > .5) a.pose = p.toPose; apply(a);
            } else { a.j = base; apply(a); }
          }
          // the ball: held or waiting, then in flight, then with whoever has it
          const u = clamp((lt - A - Wd) / Math.max(.01, 1 - A - Wd)), ue = p.r.k === 's' ? u : ease(u);
          if (tau < rel) {
            if (sF && sF.hand) { const hp = bonePos(p.from, sF.hand + 'HandMiddle1'); if (sF.foot) hp.lerp(p.sv, smooth(clamp((tau - (rel - .3)) / .3))); putBall(p.chain, hp); }
            else if (p.carry && A && lt < A) putBall(p.chain, feet(p.from, p.from.yaw));
            else if (p.svFrom && p.sv) { const k = smooth(clamp((tau - p.start) / Math.max(.05, rel - p.start))); putBall(p.chain, new THREE.Vector3(p.svFrom[0] + (p.sv.x - p.svFrom[0]) * k, .15, p.svFrom[1] + (p.sv.z - p.svFrom[1]) * k)); }
            else if (p.sv) putBall(p.chain, p.sv);
            continue;
          }
          if (u >= 1 && p.to && p.toPose === 'punch' && p.catchAt) {   // punched clear: away from goal, high, then down and rolling
            const dt = tau - arrive, ax = p.catchAt.x - p.r.x1, az = p.catchAt.z - p.r.y1, al = Math.hypot(ax, az) || 1, ang = Math.atan2(-ax, -az) + (p.r.x1 > p.catchAt.x ? -.6 : .6);
            const dir = [Math.sin(ang), Math.cos(ang)], fl = Math.min(dt, 1.1), d = 11 * fl - 2.5 * fl * fl + (dt > 1.1 ? 5.5 * (1 - Math.exp(-(dt - 1.1) * 1.5)) / 1.5 : 0);
            const y = Math.max(.15, p.catchAt.y + 6 * fl - 6 * fl * fl);
            putBall(p.chain, new THREE.Vector3(p.catchAt.x + dir[0] * d, y, p.catchAt.z + dir[1] * d)); continue;
          }
          if (u >= 1 && p.to) { putBall(p.chain, p.mc ? (p.mc.sp.foot ? p.catchAt : hands(p.to)) : p.catchAt ? hands(p.to) : feet(p.to, p.to.yaw)); continue; }
          let [x, z] = p.Q(ue), y = .15 + 4 * p.hmax * ue * (1 - ue);
          if (p.sv) { y += (p.sv.y - .15) * (1 - ue); x += (p.sv.x - p.r.x1) * (1 - ue); z += (p.sv.z - p.r.y1) * (1 - ue); }
          if (p.catchAt) { y += (p.catchAt.y - .15) * ue * ue; x += (p.catchAt.x - p.r.x2) * ue * ue; z += (p.catchAt.z - p.r.y2) * ue * ue; }
          putBall(p.chain, new THREE.Vector3(x, Math.max(.15, y), z));
        }
        if (t >= 1) L.owner = last ? (last.toPose === 'punch' ? null : last.to || null) : L.owner;
      };
      f.total = total;
      return f;
    }
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const api = {
      // The live view is being shown bigger or smaller (full screen): redraw it at the new size.
      refit() { if (L && liveOwner === api) { mount(); draw(); } },
      // Show the state after step i-1, then play step i (or jump straight to its end).
      async go(i, animate, dur) {
        const my = ++token;
        await build(); if (my !== token) return;
        mount(); home();
        for (let j = 0; j < i; j++) { const g = plan(L.seq[j]); g(1); L.T0 += g.total; }
        fade(i);
        const f = L.seq[i] ? plan(L.seq[i]) : null;
        if (!f) { draw(); return; }
        if (!animate || reduce) { f(1); draw(); return; }
        dur = f.total * 1000 * dur / 1375;   // dur is 1375 ms at 1x: keep the speed button working
        await new Promise(done => {
          const t0 = performance.now();
          const tick = now => {
            if (my !== token || liveOwner !== api) return done();
            const t = Math.min(1, (now - t0) / dur);
            f(t); draw();
            if (t < 1) requestAnimationFrame(tick); else done();
          };
          requestAnimationFrame(tick);
        });
      },
      _scene: () => L,
      // For checking: what each step does, as the animation understands it.
      async explain() { await build(); const out = []; home(); for (const st of L.seq) { const g = plan(st); g(1); L.T0 += g.total; out.push(L.lastLog); } home(); return out; },
      // Back to the still picture (full) or to the start of the animation, lines faded, ready to play.
      clear(full) {
        token++;
        if (full) { box.classList.remove('live'); if (RL && RL.domElement.parentNode === box) RL.domElement.remove(); if (liveOwner === api) liveOwner = null; return; }
        if (L && liveOwner === api) { home(); fade(-1); draw(); }
      }
    };
    fig._pv3 = api;
    return api;
  }

  /* queue: render one picture at a time, remember each */
  const cache = new Map();
  let chain = Promise.resolve();
  function picture(src) {
    const key = String(src);
    if (!cache.has(key)) { const p = chain.then(() => render(key)); chain = p.catch(() => {}); cache.set(key, p); p.catch(() => cache.delete(key)); }
    return cache.get(key);
  }
  function fill(box) {
    if (box.dataset.st) return;
    box.dataset.st = 'busy';
    box.innerHTML = '<span class="pvload">Building the pitch view…</span>';
    picture(box.dataset.src).then(url => {
      box.innerHTML = `<img src="${url}" alt="Pitch view of the drill with player models">`;
      box.dataset.st = 'done'; const f = box.closest('.dwrap, .dzdg'); if (f) { f.classList.add('pvready'); if (fsOn === f) fsRefit(f); }
    }, e => { box.dataset.st = 'err'; box.innerHTML = `<span class="pvload">${(e && e.message) || 'The pitch view could not be drawn.'} <button type="button" class="btn ghost sm pvretry">Try again</button></span>`; const b = box.querySelector('.pvretry'); if (b) b.onclick = () => { delete box.dataset.st; fill(box); }; });
  }
  const has = src => /(^|[;\n])\s*PV(\s|;|$)/.test(String(src || ''));
  // HTML for a diagram with its Top-down / 3D view switch underneath. Diagrams the coach turned the 3D view on for
  // open in 3D; every other diagram opens top-down and builds its 3D picture only when someone asks for it.
  function wrap(svgHTML, src) {
    const raw = String(src || '').trim();
    if (!raw || raw === 'G') return `<div class="dg">${svgHTML}</div>`;
    const on = has(raw), e = raw.replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
    return `<div class="pvimg" data-src="${e}"></div><div class="dg">${svgHTML}</div><div class="pvbar" role="group" aria-label="Diagram view" data-def="${on ? 'pv' : 'td'}"><button type="button" class="pvb" data-v="td" aria-pressed="${!on}">Top-down</button><button type="button" class="pvb" data-v="pv" aria-pressed="${on}">3D view</button></div>`;
  }
  function scan() {
    document.querySelectorAll('.pvbar:not([data-b])').forEach(bar => {
      bar.dataset.b = '1';
      const host = bar.parentElement, box = host.querySelector(':scope > .pvimg');
      if (bar.dataset.def === 'pv') host.classList.add('pvon');
      bar.querySelectorAll('.pvb').forEach(b => b.onclick = () => {
        const on = b.dataset.v === 'pv'; host.classList.toggle('pvon', on);
        bar.querySelectorAll('.pvb').forEach(x => x.setAttribute('aria-pressed', x === b));
        if (on && box && !box.dataset.st) fill(box);
        const rst = host.querySelector('.animbar .rst'); if (rst) rst.onclick && rst.onclick();
        if (host._pv3) host._pv3.clear(true);
        if (fsOn === host) fsRefit(host);
      });
    });
    document.querySelectorAll('.pvon > .pvimg:not([data-st])').forEach(fill);
    document.querySelectorAll('figure.dwrap:not([data-fs]), .dzdg:not([data-fs])').forEach(addFull);
  }
  /* Full screen: any diagram (top-down or 3D, still or playing) can fill the screen. It uses the browser's own full screen
     where there is one, and on phones without it (iPhone) the diagram fills the window instead. Esc or the button closes it. */
  let fsOn = null;
  function addFull(fig) {
    const dg = fig.querySelector(':scope > .dg'); if (!dg) return;
    fig.dataset.fs = '1';
    const b = document.createElement('button'); b.type = 'button'; b.className = 'fsb'; b.setAttribute('aria-pressed', 'false');
    b.innerHTML = '<span aria-hidden="true">⛶</span> Full screen'; b.title = 'Show the diagram full screen';
    const after = fig.querySelector(':scope > .pvbar') || dg; after.after(b);
    b.onclick = () => fsOn === fig ? fsExit() : fsEnter(fig);
  }
  const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
  function fsRefit(fig) {
    // the shapes of the 3D picture and of the drawing, so each fills as much of the screen as it can without cropping
    const im = fig.querySelector(':scope > .pvimg img'), cv = fig.querySelector(':scope > .pvimg canvas.pvlive');
    const ar = cv && cv.width ? cv.width / cv.height : im && im.naturalWidth ? im.naturalWidth / im.naturalHeight : 0; if (ar) fig.style.setProperty('--ar', ar.toFixed(4));
    const sv = fig.querySelector(':scope > .dg svg'), vb = sv && sv.viewBox && sv.viewBox.baseVal;
    if (vb && vb.width) fig.style.setProperty('--sar', (vb.width / vb.height).toFixed(4));
    requestAnimationFrame(() => requestAnimationFrame(() => { if (fig._pv3 && fig._pv3.refit) fig._pv3.refit(); if (fsOn === fig) { const c = fig.querySelector(':scope > .pvimg canvas.pvlive'); if (c && c.width) fig.style.setProperty('--ar', (c.width / c.height).toFixed(4)); } }));
  }
  function fsEnter(fig) {
    if (fsOn) fsExit();
    fsOn = fig; fig.classList.add('dgfs'); document.body.classList.add('fsopen');
    const b = fig.querySelector(':scope > .fsb'); if (b) { b.innerHTML = '<span aria-hidden="true">✕</span> Exit full screen'; b.setAttribute('aria-pressed', 'true'); b.title = 'Leave full screen (Esc)'; }
    const rq = fig.requestFullscreen || fig.webkitRequestFullscreen;
    if (rq) try { const r = rq.call(fig); if (r && r.then) r.then(() => { try { screen.orientation && screen.orientation.lock && matchMedia('(pointer:coarse)').matches && screen.orientation.lock('landscape').catch(() => {}); } catch (e) {} }, () => {}); } catch (e) {}
    fsRefit(fig);
  }
  function fsExit() {
    const fig = fsOn; if (!fig) return; fsOn = null;
    fig.classList.remove('dgfs'); document.body.classList.remove('fsopen');
    const b = fig.querySelector(':scope > .fsb'); if (b) { b.innerHTML = '<span aria-hidden="true">⛶</span> Full screen'; b.setAttribute('aria-pressed', 'false'); b.title = 'Show the diagram full screen'; }
    if (fsEl()) { const ex = document.exitFullscreen || document.webkitExitFullscreen; try { const r = ex && ex.call(document); if (r && r.catch) r.catch(() => {}); } catch (e) {} }
    try { screen.orientation && screen.orientation.unlock && screen.orientation.unlock(); } catch (e) {}
    fsRefit(fig);
  }
  const fsChange = () => { if (fsOn && !fsEl()) fsExit(); };
  document.addEventListener('fullscreenchange', fsChange); document.addEventListener('webkitfullscreenchange', fsChange);
  addEventListener('keydown', e => { if (e.key === 'Escape' && fsOn) fsExit(); });
  addEventListener('resize', () => { if (fsOn) fsRefit(fsOn); });
  addEventListener('hashchange', () => { if (fsOn) fsExit(); });
  const start = () => { new MutationObserver(() => requestAnimationFrame(scan)).observe(document.body, {childList: true, subtree: true}); scan(); };
  if (document.body) start(); else addEventListener('DOMContentLoaded', start);

  window.GKPitch = {render: picture, wrap, has, read, controller, KITS, KIT_NAMES, POSES, SIDED};
})();

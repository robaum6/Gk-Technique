{
/* Coach uploads: shared library in db, original files in assets, drafts by Claude (sample). */
const G = window.GK, A = window.GKapp, esc = A.esc;
const $ = s => document.querySelector(s);
G.community = [];
G.mine = [];
G.verified = new Set();
G.verInfo = {};
G.hidden = new Set();
let myReq = null, reqs = [];
G.views = G.views || {};
G.hooks = G.hooks || {};

let db = null, user = null, assets = null, sample = null, me = null, isAdmin = false, isOwner = false, canWrite = null, ready = false;
const byCoach = new Map(), subs = new Map();

/* ---------- Clean anything that comes from the shared store or from Claude ---------- */
const TOPICS = G.topics.map(t => t.id);
const str = (v, n = 600) => typeof v === 'string' ? v.trim().slice(0, n) : '';
const arr = (v, n = 20, m = 400) => Array.isArray(v) ? v.filter(x => typeof x === 'string' && x.trim()).slice(0, n).map(x => x.trim().slice(0, m)) : [];
const dgs = v => typeof v === 'string' ? v.replace(/[^A-Za-z0-9 .;#@\-\n]/g, '').slice(0, 4000) : '';
const block = (b, isGame) => {
  if (!b || typeof b !== 'object') return null;
  const o = {name: str(b.name, 120) || (isGame ? 'In-goal activity' : 'Activity'), min: str(b.min, 40), setup: str(b.setup, 900), seq: arr(b.seq, 16, 500), reps: str(b.reps, 400), cp: arr(b.cp, 14, 300), dg: dgs(b.dg)};
  if (isGame) o.score = str(b.score, 400);
  const v = b.vid;
  if (v && typeof v === 'object' && typeof v.url === 'string' && /^https:\/\//.test(v.url) && v.url.length < 1200) o.vid = {url: v.url, dur: Math.max(0, Math.min(600, Number(v.dur) || 0)), name: str(v.name, 120)};
  return o;
};
function clean(o) {
  o = o && typeof o === 'object' ? o : {};
  const progs = (o.tech && Array.isArray(o.tech.progs) ? o.tech.progs : []).map(b => block(b)).filter(Boolean).slice(0, 5);
  const game = block(o.game, true);
  return {
    title: str(o.title, 120) || 'Untitled session',
    topic: TOPICS.includes(o.topic) ? o.topic : 'ss',
    level: 'BAE'.includes(o.level) && o.level.length === 1 ? o.level : 'B',
    subs: arr(o.subs, 8, 40),
    moment: str(o.moment, 80),
    objective: str(o.objective, 500),
    equip: str(o.equip, 300) || 'See diagram',
    source: str(o.source, 200),
    author: str(o.author, 80),
    fmt: o.fmt === 'one' || o.fmt === 'group' ? o.fmt : '',
    tech: {min: str(o.tech && o.tech.min, 40), progs: progs.length ? progs : [{name: 'Activity', min: '', setup: '', seq: [], reps: '', cp: [], dg: ''}]},
    game: game && (game.seq.length || game.dg) ? game : null,
    noGame: str(o.noGame, 300),
    warm: o.warm && G.warmups.some(w => w.id === o.warm.id) ? {id: o.warm.id, note: str(o.warm.note, 200)} : o.warm && o.warm.id === 'custom' ? {id: 'custom', name: str(o.warm.name, 80), note: str(o.warm.note, 200)} : null,
    end: (() => { const e = o.end && typeof o.end === 'object' ? Object.assign({}, o.end, o.end.note && !o.end.setup ? {setup: o.end.note} : {}) : null; const b = block(e, true); return b && (str(e.name, 120) || b.seq.length || b.dg) ? Object.assign(b, {name: str(e.name, 120) || 'End of session game'}) : null; })(),
    dist: str(o.dist, 400), q: arr(o.q, 6, 200), easier: str(o.easier, 400), harder: str(o.harder, 400)
  };
}
const fromDoc = (uid, snap) => {
  const v = snap.data() || {};
  const s = clean(v.s);
  const files = Array.isArray(v.files) ? v.files.filter(f => f && typeof f.id === 'string' && /^[\w-]+$/.test(f.id)).map(f => ({id: f.id, url: typeof f.url === 'string' && /^https:\/\//.test(f.url) ? f.url.slice(0, 1000) : '', name: str(f.name, 80) || 'Original plan', type: str(f.type, 60)})) : [];
  return Object.assign(s, {id: 'up-' + snap.id, up: {uid, sid: snap.id, files}, at: +v.at || 0});
};
const spath = (uid, sid, priv) => (priv ? 'priv/' : 'lib/') + uid + '/s/' + sid;
const findUp = sid => G.community.find(x => x.up.sid === sid) || G.mine.find(x => x.up.sid === sid);
const rebuild = () => {
  G.community = [...byCoach.values()].flat();
  const h = location.hash.slice(1);
  if ((h === 'library' || h.startsWith('library-')) && !document.querySelector('.edm')) { libView(h.slice(8) || undefined); return; }
  if (h === 'favorites' && G.views.favorites) { G.views.favorites(); return; }
  if ((h === 'coaches' || h.startsWith('coach-')) && G.views.coaches) { const ae = document.activeElement; if (!(ae && ae.closest && ae.closest('.coachidx input'))) G.views.coaches(h); return; }
  if (h === 'home' || h === '' || h === 'group' || h === 'one' || h.includes('topic-')) A.refresh();
  else if (h.startsWith('up-') && !document.querySelector('.edm')) { if (/Loading coach upload/.test(($('#view h1') || {}).textContent || '')) A.route(); else if (G.community.some(x => x.id === h) || G.mine.some(x => x.id === h)) A.rerender(); }
};

if (/^#(upload|edit-)/.test(location.hash)) setTimeout(() => A.route(), 0);
/* ---------- Connect ---------- */
(async () => {
  const c = window.claude;
  if (!c || !c.use) { ready = true; return; }
  try {
    [db, user] = await Promise.all([c.use('db'), c.use('user')]);
    if (user) {
      try { me = await user.id(); } catch (e) {}
      try { isAdmin = !!(await user.canEdit()); } catch (e) {}
      try { isOwner = !!(await user.isOwner()); } catch (e) {}
      try { canWrite = await user.can('data.write'); } catch (e) {}
    }
    [assets, sample] = await Promise.all([c.use('assets').catch(() => null), c.use('sample').catch(() => null)]);
  } catch (e) {}
  ready = true;
  if (location.hash.slice(1) === 'upload' || location.hash.startsWith('#edit-')) A.route();
  if (!db) return;
  db.collection('ovr').onSnapshot(snap => {
    const o = {};
    for (const d of snap.docs) { const v = d.data() || {}, c = {}; for (const k of Object.keys(v)) if (/^(p\d|g|e)$/.test(k)) c[k] = dgs(v[k]); o[d.id] = c; }
    G.ovr = o;
    const h = location.hash.slice(1);
    if (!document.querySelector('.edm') && G.sessions.some(x => x.id === h)) A.rerender();
  }, () => {});
  db.collection('ver').onSnapshot(snap => {
    G.verified = new Set(snap.docs.map(d => d.id));
    G.verInfo = {}; for (const d of snap.docs) { const v = d.data() || {}; G.verInfo[d.id] = {name: str(v.name, 80), at: +v.at || 0}; }
    vRefresh();
    const h = location.hash.slice(1);
    if (document.querySelector('.edm')) return;
    if (h === 'home' || h === '' || h === 'group' || h === 'one' || h.includes('topic-')) A.refresh(); else if (h.startsWith('up-')) A.rerender();
  }, () => {});
  if (me) db.doc('req/' + me).onSnapshot(sn => { const v = sn.exists ? sn.data() || {} : null; myReq = v ? {name: str(v.name, 80), about: str(v.about, 500), at: +v.at || 0, status: v.status === 'declined' ? 'declined' : 'pending'} : null; vRefresh(); }, () => {});
  db.collection('hide').onSnapshot(sn => {
    G.hidden = new Set(sn.docs.map(d => d.id));
    if (document.querySelector('.edm')) return;
    const h = location.hash.slice(1);
    if (G.hidden.has(h)) { location.hash = 'home'; return; }
    if (h === 'home' || h === '' || h === 'group' || h === 'one' || h.includes('topic-')) A.refresh();
    vRefresh();
  }, () => {});
  if (me) db.collection('priv/' + me + '/s').onSnapshot(sn => { G.mine = sn.docs.map(x => { const o = fromDoc(me, x); o.up.priv = true; return o; }); rebuild(); }, () => {});
  if (isOwner) db.collection('req').onSnapshot(sn => { reqs = sn.docs.map(d => { const v = d.data() || {}; return {uid: d.id, name: str(v.name, 80), about: str(v.about, 500), at: +v.at || 0, status: v.status === 'declined' ? 'declined' : 'pending'}; }).filter(r => r.status === 'pending').sort((a, b) => a.at - b.at); vRefresh(); }, () => {});
  db.collection('lib').onSnapshot(snap => {
    const ids = new Set(snap.docs.map(d => d.id));
    for (const id of ids) if (!subs.has(id)) {
      subs.set(id, db.collection('lib/' + id + '/s').onSnapshot(s2 => { byCoach.set(id, s2.docs.map(x => fromDoc(id, x))); rebuild(); }, () => {}));
    }
    for (const [id, off] of subs) if (!ids.has(id)) { try { off(); } catch (e) {} subs.delete(id); byCoach.delete(id); }
    rebuild();
  }, () => {});
})();

/* ---------- Files ---------- */
let pdfReady = null;
function loadPdf() {
  if (pdfReady) return pdfReady;
  pdfReady = new Promise((res, rej) => {
    const sc = document.createElement('script');
    sc.src = 'lib/pdf.min.js';
    sc.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'lib/pdf.worker.min.js'; res(window.pdfjsLib); };
    sc.onerror = () => { pdfReady = null; rej(new Error('Could not load the PDF reader.')); };
    document.head.appendChild(sc);
  });
  return pdfReady;
}
const toJpeg = (canvas) => new Promise(r => canvas.toBlob(r, 'image/jpeg', 0.86));
async function readPdf(file, maxPages) {
  const lib = await loadPdf();
  const pdf = await lib.getDocument({data: await file.arrayBuffer()}).promise;
  const images = [], text = [];
  for (let i = 1; i <= Math.min(pdf.numPages, maxPages); i++) {
    const page = await pdf.getPage(i);
    try { const tc = await page.getTextContent(); text.push(tc.items.map(it => it.str).join(' ')); } catch (e) {}
    const v1 = page.getViewport({scale: 1}), vp = page.getViewport({scale: Math.min(2.2, 1600 / v1.width)});
    const cv = document.createElement('canvas'); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
    await page.render({canvasContext: cv.getContext('2d'), viewport: vp}).promise;
    images.push(await toJpeg(cv));
  }
  return {images, text: text.join('\n\n'), pages: pdf.numPages};
}
async function readImage(file) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
  const cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
  cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
  return toJpeg(cv);
}

/* ---------- Prompt ---------- */
const DSL = `DIAGRAM LANGUAGE for "dg" (one string per block):
Top-down view in yards, goal at the top. The goal line is y=0 and y grows down the field, away from the goal. x=0 is the center of the goal; negative x is the left side of the picture, positive x the right side.
Landmarks: goal posts at x=-4 and x=4; 6-yard box x -10..10, y 0..6; penalty spot (0,12); 18-yard box x -22..22, y 0..18.
Commands are separated by ";".
  G                 full-size goal at the top (draw it whenever the drill uses the big goal)
  F                 open field with no box markings (use when the picture shows no penalty box)
  FULL              full pitch, 100 x 64 yards: halfway line at y=50, second goal at y=100, touchlines at x=-32 and x=32 (use only when the picture shows the whole field)
  N x y rot         mini/pop-up goal. rot: 0 = opening faces down the field, 180 = opening faces up toward the goal line, 90 = opening faces left, -90 = opening faces right; angles in between are fine
  K x y [label]     goalkeeper (label GK by default; a second goalkeeper: K x y GK2)
  S x y label       server, e.g. S 8 14 S1
  A x y [label]     attacker      D x y [label]  defender
  C x y [r|y|b|o|w] cone        O x y [r|y|b|o|w] flat dot/disc
  P x y             pole        M x y  mannequin      H x y [rot] hurdle      B x y  ball
  Q x y label       step marker badge (A-H or 1-6) placed on the pitch, for steps that have no arrow
  T x y words       short text label
  L x1 y1 x2 y2     dashed guide line (for example the sides of a goal made with poles)
Arrows: <type> x1 y1 x2 y2 [label] [bend]
  p pass or roll along the ground   s shot   h aerial ball: bubble, volley, throw, chip, cross
  r player run without the ball     g goalkeeper movement     d dribble
  label: one letter A-H, or #1, #2, #3 for numbers. bend: optional curve in yards (positive bows to the right of the direction of travel); 0 = straight. All arrows, h included, are straight unless a bend is given; leave the bend out.
Link each arrow to the player who plays or runs it by adding @ and their label at the end, e.g. "p 0 16.5 -7.6 6.6 C @S2", "r -13 12.4 -9.4 9.2 D @A1", "g -0.6 1.6 -3.4 3.6 E @GK". Start an arrow at the player's exact coordinates when it comes from a player, and end it at the target player's coordinates or at the target spot.
Session-planner line styles: black dashed line = p; red solid line = r, or g when it is the goalkeeper moving; yellow dashed line = h (a served ball in the air), or g if it is clearly the goalkeeper's movement; wavy line = d; a struck ball at goal described as a shot = s.
Use distances from the text when given ("S1 14-18 yards up and 5-8 yards wide" means about S 6.5 16 S1); otherwise estimate from the picture using the box lines. Draw every player, cone, pole, mannequin, hurdle and goal shown, and only the arrows shown in the picture, with the same letters or numbers.
Poses for the 3D pitch view: after a player's label you may add ONE pose word starting with a dot. Goalkeeper: .set (set position), .w (W catch, high ball), .bask (basket catch, ball at the chest), .lowl / .lowr (low or collapse dive), .divl / .divr (extension dive), .punch, .kick (goal kick or volley), .throw (overarm throw), .roll (roll out), .pass, .run. Servers and players: .kick (shot, strike, volley, and bubble shots, which are kicked), .pass (pass or roll along the ground), .lob (underarm serve from the hands, only when the plan says the ball is served by hand), .throw (overarm throw), .run, .stand. A goalkeeper catching bubbles or high balls is .w; low shots at the body .bask or .set. Dive sides are the goalkeeper's own: the keeper faces out of the goal, so a ball to the left of the picture (negative x) is a dive to the keeper's RIGHT (.divr or .lowr), and positive x is .divl or .lowl. Give the goalkeeper the pose of the main action in that activity and each server the pose of how they play the ball, e.g. "K 0 1 GK .divr;S 0 14 S1 .kick". Leave the pose out if unsure.
Example: G;K 0 1 GK;S 15 13 S1;S 0 16.5 S2;S -14 13 S3;C -11 10 r;p 14.2 12.4 1.2 1.8;p 0 2.2 0 15.2;p 0 16.5 -7.6 6.6;r -13 12.4 -9.4 9.2;g -0.6 1.6 -3.4 3.6`;
const SCHEMA = `Return ONLY one JSON object, no prose, with exactly these fields:
{"title": "the plan's title",
 "topic": "fw | ss | dv | ov | cb | cr",
 "level": "B | A | E",
 "fmt": "one if the plan is written for 1 or 2 goalkeepers (1-on-1 / private session), otherwise empty",
 "subs": ["3 to 6 short focus tags, e.g. Block save, Recovery"],
 "moment": "Defending the goal | Defending the space | Defending the box | Attacking (distribution), or a combination with an arrow",
 "objective": "one sentence saying what the session works on, based on the plan",
 "equip": "equipment visible in the diagrams or listed in the plan, comma separated",
 "source": "\\"<plan title>\\" · <author name if shown> · <difficulty if shown>",
 "tech": {"min": "total technical time if given, else empty", "progs": [
   {"name": "Activity 1 · short name", "min": "time if given", "setup": "organisation/setup text", "seq": ["one step per action, in order"], "reps": "reps, rounds, flips or progressions text", "cp": ["coaching points for this activity"], "dg": "diagram"}]},
 "game": {"name": "...", "min": "", "setup": "", "seq": [], "reps": "", "score": "scoring if given", "cp": [], "dg": ""} or null}
topic: fw = footwork & handling, ss = shot stopping, dv = diving, ov = 1v1s, cb = cutbacks, cr = crosses. level: B = beginner/classic, A = advanced/moderate, E = elite/difficult/academy.`;
const RULES = `You turn a youth goalkeeper coach's session plan into structured data for a club goalkeeper program website.
Rules:
- Transcribe the coach's own wording for setup, steps, reps and coaching points. Fix only spelling and capital letters. Never invent drills, coaching points, times, scoring or equipment that are not in the plan. Leave a field empty ("" or []) when the plan does not have it.
- Each screen/activity of the plan becomes one block, in the plan's order. Put them in tech.progs, except: if the LAST screen is a game-like or multi-situational activity played in or at a goal, put it in "game" instead. If there is no such screen, set "game" to null.
- Steps: split the plan's sentences into one action per step. If the diagram labels actions with letters or numbers, start the step with that label then " — ", e.g. "A — S1 passes to the GK." or "1 — GK rolls to A1." Otherwise do not add labels.
- Draw a diagram for every block, matching its picture as exactly as you can.`;

function buildPrompt(text, hint, prev, feedback) {
  let p = RULES + '\n\n' + DSL + '\n\n' + SCHEMA + '\n\n';
  if (hint.topic) p += `The coach says this session belongs to topic "${hint.topic}". `;
  if (hint.level) p += `The coach says its level is "${hint.level}". `;
  if (hint.fmt) p += hint.fmt === 'one' ? 'The coach says this is a 1-on-1 session for 1 or 2 goalkeepers (fmt "one"). ' : 'The coach says this is a group session (fmt "group"). ';
  if (hint.notes) p += `\nNotes from the coach (follow them): """${hint.notes.slice(0, 1200)}"""\n`;
  if (text) p += `\nText extracted from the plan (use it for exact wording):\n"""${text.slice(0, 12000)}"""\n`;
  p += '\nThe plan\'s pages or screenshots are attached as images.';
  if (prev) p += `\n\nHere is the current draft:\n${JSON.stringify(prev)}\n\nThe coach wants these changes: """${feedback.slice(0, 1500)}"""\nReturn the full updated JSON object. Change only what the coach asked for and keep everything else exactly the same.`;
  return p;
}
function parseJSON(t) {
  if (t && typeof t === 'object') return t;
  const s = String(t || ''), i = s.indexOf('{'), j = s.lastIndexOf('}');
  if (i < 0 || j < i) throw new Error('AI did not return a session. Try again.');
  return JSON.parse(s.slice(i, j + 1));
}

/* ---------- Upload view ---------- */
const st = {priv: false, files: [], images: [], text: '', draft: null, editing: null, busy: false, hint: {topic: '', level: '', fmt: '', notes: ''}};
const levelName = k => G.levels[k].name;
function msg(h, p, extra = '') { return `<div class="wrap page up"><h1>${h}</h1><p>${p}</p>${extra}</div>`; }

G.views.upload = (editSid) => {
  const v = $('#view');
  if (editSid) { location.replace('#design-up-' + editSid); return; }
  if (!st.files.length && !st.draft && !st.busy) st.hint.fmt = G.newFmt === 'one' ? 'one' : '';
  if (!ready) { v.innerHTML = msg('Upload a session', 'Connecting…'); return; }
  if (!db || !me) { v.innerHTML = msg('Upload a session', 'Sign in to upload your session plans. It only takes a moment.', '<p><button class="btn pri" onclick="window.GKSignIn && GKSignIn()">Sign in or create an account</button></p>'); return; }
  if (editSid) {
    const s = findUp(editSid);
    if (!s) { v.innerHTML = msg('Edit a session', 'Loading that session… If it doesn\'t appear, it may have been removed. <a href="#group">Back to all sessions</a>'); return; }
    if (s.up.uid !== me && !isOwner) { v.innerHTML = msg('Edit a session', 'Only the coach who uploaded this session, or the program owner, can edit it.'); return; }
    if (!st.editing || st.editing.sid !== editSid) {
      const copy = JSON.parse(JSON.stringify(s)); ['id', 'up', 'at', 'n'].forEach(k => delete copy[k]);
      Object.assign(st, {files: [], images: [], text: '', draft: clean(copy), editing: {sid: editSid, uid: s.up.uid, files: s.up.files, at: s.at}});
    }
  } else if (st.editing) Object.assign(st, {files: [], images: [], text: '', draft: null, editing: null});
  render();
};

function render() {
  const v = $('#view');
  const ed = st.editing;
  v.innerHTML = `<div class="wrap page up">
   <h1>${ed ? 'Edit a coach upload' : 'Upload a session'}</h1>
   <p>${ed ? 'Change the details, or ask AI for changes, then save. It updates in the program for every coach.' : 'Add your session plan as a PDF or screenshots. AI reads it and drafts the session sheet and diagrams in the program format. Check the draft, fix anything with a quick note, then publish. It goes live for every coach straight away.'}</p>
   ${ed ? '' : `<section class="upcard" id="step1">
    <h2><span class="stepn">1</span>Your session plan</h2>
    <label class="drop" id="drop"><input type="file" id="file" accept="application/pdf,image/png,image/jpeg,image/webp" multiple><b>Choose a PDF or screenshots</b><span>or drop them here · PDF, PNG or JPG</span></label>
    <div id="flist" class="flist">${st.files.map((f, i) => `<span class="fchip">${esc(f.name)}<button data-rm="${i}" aria-label="Remove ${esc(f.name)}">×</button></span>`).join('')}</div>
    <div class="ugrid">
     <label>Topic<select id="htopic"><option value="">Choose a topic</option>${G.topics.map(t => `<option value="${t.id}" ${st.hint.topic === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>
     <label>Level<select id="hlevel"><option value="">Choose a level</option>${Object.entries(G.levels).map(([k, l]) => `<option value="${k}" ${st.hint.level === k ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select></label>
     <label>Group or 1-on-1<select id="hfmt"><option value="" ${!st.hint.fmt ? 'selected' : ''}>Choose group or 1-on-1</option><option value="group" ${st.hint.fmt === 'group' ? 'selected' : ''}>Group · 3–6 GKs</option><option value="one" ${st.hint.fmt === 'one' ? 'selected' : ''}>1-on-1 · 1–2 GKs</option></select></label>
     <label class="wide">Notes<textarea id="hnotes" rows="2" placeholder="e.g. Screen 3 is the in-goal game. S2 starts on the 6.">${esc(st.hint.notes)}</textarea></label>
    </div>
    <div class="row"><button class="btn pri" id="go" ${st.files.length && !st.busy ? '' : 'disabled'}>${st.draft ? 'Draft again from the file' : 'Draft my session'}</button><span class="status" id="status" role="status"></span></div>
    ${sample ? '' : '<p class="warn">Sign in to use automatic drafting.</p>'}
   </section>`}
   ${st.draft ? editorHTML() : ''}
  </div>`;
  bind();
}

function editorHTML() {
  const d = st.draft;
  return `<section class="upcard" id="step2">
   <h2><span class="stepn">${st.editing ? '1' : '2'}</span>Check the draft</h2>
   <div class="ugrid">
    <label class="wide">Title<input id="etitle" value="${esc(d.title)}" maxlength="120"></label>
    <label class="wide">Coach's name<input id="eauthor" value="${esc(d.author || '')}" maxlength="80" placeholder="Your name, shown on the session" autocomplete="name"></label>
    <label>Topic<select id="etopic">${G.topics.map(t => `<option value="${t.id}" ${d.topic === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>
    <label>Group or 1-on-1<select id="efmt"><option value="group" ${d.fmt !== 'one' ? 'selected' : ''}>Group · 3–6 GKs</option><option value="one" ${d.fmt === 'one' ? 'selected' : ''}>1-on-1 · 1–2 GKs</option></select></label>
    <label>Level<select id="elevel">${Object.entries(G.levels).map(([k, l]) => `<option value="${k}" ${d.level === k ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select></label>
    <label class="wide">Objective<textarea id="eobj" rows="2" maxlength="500">${esc(d.objective)}</textarea></label>
   </div>
   <div class="ask">
    <label for="fb"><b>Anything wrong? Tell AI what to change</b></label>
    <textarea id="fb" rows="2" placeholder="e.g. In Activity 2, S2 is central at 14 yards. Add the coaching point about patience. Make Screen 3 the in-goal block."></textarea>
    <div class="row"><button class="btn" id="revise" ${st.busy || !sample ? 'disabled' : ''}>Ask AI to change it</button><span class="status" id="status2" role="status"></span></div>
   </div>
   ${visHTML('vis', st.priv)}
   <div class="row pubrow"><button class="btn pri" id="publish" ${st.busy ? 'disabled' : ''}>${st.editing ? 'Save changes' : st.priv ? 'Save to my library' : 'Publish to the program'}</button>${st.editing ? `<a class="btn ghost" href="#up-${esc(st.editing.sid)}">Cancel</a>` : '<button class="btn ghost" id="reset">Start over</button>'}<button class="btn ghost" id="todesign">Fine-tune in the session designer</button><span class="status" id="status3" role="status"></span></div>
  </section>
  <h2 class="prevh">Preview</h2>
  <div id="preview">${A.sheetHTML(Object.assign({}, d, {id: 'preview', n: ''}), true)}</div>`;
}

function setStatus(id, t, bad) { const el = document.getElementById(id); if (el) { el.textContent = t; el.classList.toggle('bad', !!bad); } }
function bind() {
  const file = $('#file'), drop = $('#drop');
  if (file) {
    const add = list => {
      for (const f of list) {
        if (!/^(application\/pdf|image\/(png|jpe?g|webp))$/.test(f.type)) { setStatus('status', `${f.name} isn't a PDF or image.`, true); continue; }
        if (f.size > 30 * 1024 * 1024) { setStatus('status', `${f.name} is over 30 MB.`, true); continue; }
        st.files.push(f);
      }
      st.files = st.files.slice(0, 6); st.images = []; render();
    };
    file.onchange = () => add(file.files);
    drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
    drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); add(e.dataTransfer.files); };
    document.querySelectorAll('[data-rm]').forEach(b => b.onclick = e => { e.preventDefault(); st.files.splice(+b.dataset.rm, 1); st.images = []; render(); });
    $('#htopic').onchange = e => st.hint.topic = e.target.value;
    $('#hlevel').onchange = e => st.hint.level = e.target.value;
    $('#hfmt').onchange = e => st.hint.fmt = e.target.value;
    $('#hnotes').oninput = e => st.hint.notes = e.target.value;
    $('#go').onclick = () => draft();
  }
  if (st.draft) {
    const upd = () => { $('#preview').innerHTML = A.sheetHTML(Object.assign({}, st.draft, {id: 'preview', n: ''}), true); bindPreview(upd); };
    bindPreview(upd);
    $('#etitle').oninput = e => { st.draft.title = e.target.value.slice(0, 120); upd(); };
    $('#eauthor').oninput = e => { st.draft.author = e.target.value.slice(0, 80); try { localStorage.setItem('gkCoachName', st.draft.author); } catch (x) {} upd(); };
    $('#etopic').onchange = e => { st.draft.topic = e.target.value; upd(); };
    $('#elevel').onchange = e => { st.draft.level = e.target.value; upd(); };
    $('#efmt').onchange = e => { st.draft.fmt = e.target.value; upd(); };
    $('#eobj').oninput = e => { st.draft.objective = e.target.value.slice(0, 500); upd(); };
    $('#revise').onclick = () => revise();
    $('#publish').onclick = () => publish();
    bindVis('vis', v => { st.priv = v; const b = $('#publish'); if (b && !st.editing) b.textContent = v ? 'Save to my library' : 'Publish to the program'; });
    const r = $('#reset'); if (r) r.onclick = () => { Object.assign(st, {files: [], images: [], text: '', draft: null}); render(); };
    const td = $('#todesign'); if (td) td.onclick = () => { G.designPreload = JSON.parse(JSON.stringify(st.draft)); Object.assign(st, {files: [], images: [], text: '', draft: null}); location.hash = 'design'; };
  }
}

async function prepare() {
  if (st.images.length) return;
  const lim = sample && sample.limits ? await sample.limits().catch(() => ({})) : {};
  const maxImgs = typeof lim.images === 'number' ? Math.max(1, lim.images) : 6;
  const imgs = [], texts = [];
  for (const f of st.files) {
    if (imgs.length >= maxImgs) break;
    if (f.type === 'application/pdf') { const r = await readPdf(f, maxImgs - imgs.length); imgs.push(...r.images); if (r.text) texts.push(r.text); }
    else imgs.push(await readImage(f));
  }
  st.images = imgs; st.text = texts.join('\n\n');
}
let ctrl = null;
async function ask(prompt, statusId) {
  if (ctrl) ctrl.abort(); ctrl = new AbortController();
  const lim = sample.limits ? await sample.limits().catch(() => ({})) : {};
  const opts = {modelTier: 'complex', signal: ctrl.signal, onText: ({text}) => setStatus(statusId, text && text !== 'Thinking...' ? `AI is writing the sheet… ${text.length.toLocaleString()} characters` : 'AI is reading the plan…')};
  if (lim.images !== false && st.images.length) opts.images = st.images;
  const r = await sample(prompt, opts);
  if (r.truncated) throw new Error('The draft was cut off. Try again, or upload fewer pages.');
  return clean(parseJSON(r.text));
}
const errText = e => e && e.code === 'not_granted' ? 'Sign in to use AI drafting.' : e && e.code === 'rate_limited' ? 'Too many requests right now. Wait a minute and try again.' : (e && e.message) || 'Something went wrong. Try again.';
async function draft() {
  const miss = [!st.hint.topic && 'a topic', !st.hint.level && 'a level', !st.hint.fmt && 'group or 1-on-1'].filter(Boolean);
  if (miss.length) return setStatus('status', 'Choose ' + miss.join(', ') + ' first.', true);
  if (!sample) return setStatus('status', 'Automatic drafting isn\'t available here.', true);
  st.busy = true; $('#go').disabled = true;
  try {
    setStatus('status', 'Reading your file…');
    await prepare();
    if (!st.images.length) throw new Error('Could not read any pages from that file.');
    setStatus('status', 'AI is reading the plan…');
    st.draft = await ask(buildPrompt(st.text, st.hint), 'status');
    try { if (!st.draft.author) st.draft.author = localStorage.getItem('gkCoachName') || ''; } catch (x) {}
    if (st.hint.topic) st.draft.topic = st.hint.topic;
    if (st.hint.level) st.draft.level = st.hint.level;
    if (st.hint.fmt) st.draft.fmt = st.hint.fmt;
    st.busy = false; render();
    setStatus('status3', 'Draft ready. Check the preview below before publishing.');
    document.getElementById('step2').scrollIntoView({behavior: 'smooth'});
  } catch (e) { st.busy = false; const g = $('#go'); if (g) g.disabled = false; if (e.name !== 'AbortError') setStatus('status', errText(e), true); }
}
async function revise() {
  const fb = $('#fb').value.trim();
  if (!fb) return setStatus('status2', 'Write what should change first.', true);
  st.busy = true; $('#revise').disabled = true; $('#publish').disabled = true;
  try {
    if (st.files.length) await prepare();
    setStatus('status2', 'AI is making the changes…');
    st.draft = await ask(buildPrompt(st.text, st.hint, st.draft, fb), 'status2');
    st.busy = false; render();
    setStatus('status2', 'Updated. Check the preview.');
  } catch (e) { st.busy = false; $('#revise').disabled = false; $('#publish').disabled = false; if (e.name !== 'AbortError') setStatus('status2', errText(e), true); }
}
const rid = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), b => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
async function publish() {
  if (!me) return setStatus('status3', 'Could not tell who you are. Reload the page and try again.', true);
  st.busy = true; $('#publish').disabled = true;
  try {
    const ed = st.editing, uid = ed ? ed.uid : me, sid = ed ? ed.sid : rid();
    let files = ed ? ed.files : [];
    if (!ed && st.files.length && assets) {
      setStatus('status3', 'Saving your original file…');
      files = [];
      for (const f of st.files) { try { const r = await assets.upload(f); files.push({id: r.id, url: r.url || '', name: f.name.slice(0, 80), type: r.contentType || f.type}); } catch (e) {} }
    }
    setStatus('status3', st.priv ? 'Saving…' : 'Publishing…');
    if (!st.priv) await db.doc('lib/' + uid).set({at: Date.now()});
    await db.doc(spath(uid, sid, st.priv)).set({s: clean(st.draft), files, at: ed ? ed.at : Date.now(), edited: Date.now()});
    Object.assign(st, {priv: false, files: [], images: [], text: '', draft: null, editing: null, busy: false});
    location.hash = 'up-' + sid;
  } catch (e) { st.busy = false; $('#publish').disabled = false; setStatus('status3', 'Could not publish: ' + errText(e), true); }
}

/* ---------- Diagram editor hooks ---------- */
const blockOf = (sess, k) => k === 'g' ? sess.game : k === 'e' ? sess.end : sess.tech.progs[+k.slice(1)];
const blockName = (sess, k) => { const b = blockOf(sess, k); return b ? 'Edit diagram · ' + b.name : 'Edit diagram'; };
function bindPreview(upd) {
  if (!window.GKEditor) return;
  document.querySelectorAll('#preview .dwrap[data-k]').forEach(w => {
    const b = w.querySelector('.dgedit'), k = w.dataset.k; if (!b) return;
    b.hidden = false;
    b.onclick = () => { const blk = blockOf(st.draft, k); if (!blk) return; GKEditor.open(blk.dg, {title: blockName(st.draft, k), onSave: dg => { blk.dg = dgs(dg); upd(); }}); };
  });
}
G.hooks.afterSheet = (s) => {
  if (db && isOwner && !s.up && !document.querySelector('.sheet.preview')) {
    const body = document.querySelector('.sheet .sh-body');
    if (body && !document.getElementById('owndel')) {
      const d = document.createElement('div'); d.className = 'upact'; d.id = 'owndel';
      d.innerHTML = '<button class="btn ghost danger" id="odel">Delete session</button><span class="small">Only you, as the program owner, see this.</span>';
      body.insertBefore(d, body.children[1] || null);
      const b = d.querySelector('#odel');
      b.onclick = async () => {
        if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again to delete for every coach'; setTimeout(() => { if (b.isConnected) { b.dataset.sure = ''; b.textContent = 'Delete session'; } }, 4000); return; }
        b.disabled = true;
        try { await db.doc('hide/' + s.id).set({title: str(s.title, 120), at: Date.now()}); location.hash = 'topic-' + s.topic; }
        catch (e) { b.disabled = false; b.textContent = 'Could not delete: ' + errText(e); }
      };
    }
  }
  if (!window.GKEditor || !db) return;
  const allowed = s.up ? (s.up.uid === me || isOwner) : isOwner;
  if (!allowed) return;
  document.querySelectorAll('.sheet:not(.preview) .dwrap[data-k]').forEach(w => {
    const b = w.querySelector('.dgedit'), k = w.dataset.k; if (!b) return;
    b.hidden = false;
    const cur = () => { const blk = blockOf(s, k); const ov = (G.ovr && G.ovr[s.id]) || {}; return ov[k] || (blk && blk.dg) || ''; };
    const hasOv = !s.up && G.ovr && G.ovr[s.id] && G.ovr[s.id][k];
    b.onclick = () => GKEditor.open(cur(), {
      title: blockName(s, k),
      onSave: dg => saveDg(s, k, dgs(dg)),
      onReset: hasOv ? () => saveDg(s, k, null) : null
    });
  });
};
async function saveDg(s, k, dg) {
  try {
    if (s.up) {
      const blk = blockOf(s, k); if (!blk) return;
      blk.dg = dg || '';
      const copy = JSON.parse(JSON.stringify(s)); ['id', 'up', 'at', 'n'].forEach(x => delete copy[x]);
      A.rerender();
      await db.doc(spath(s.up.uid, s.up.sid, s.up.priv)).set({s: clean(copy), files: s.up.files, at: s.at || Date.now(), edited: Date.now()});
    } else {
      const cur = Object.assign({}, (G.ovr && G.ovr[s.id]) || {});
      if (dg) cur[k] = dg; else delete cur[k];
      G.ovr = Object.assign({}, G.ovr, {[s.id]: cur});
      A.rerender();
      if (Object.keys(cur).length) await db.doc('ovr/' + s.id).set(cur); else await db.doc('ovr/' + s.id).delete();
    }
  } catch (e) {
    const a = document.querySelector('.sheet .sh-body');
    if (a) { const p = document.createElement('p'); p.className = 'warn'; p.textContent = 'Could not save the diagram: ' + errText(e); a.prepend(p); }
  }
}

/* ---------- On a coach-upload sheet ---------- */
G.hooks.afterSession = async (s) => {
  const by = $('#upby'), fl = $('#upfiles'), act = $('#upact');
  if (fl) fl.innerHTML = s.up.files.map(f => `<a class="flink" href="${esc(f.url || '#')}" target="_blank" rel="noopener">View original: ${esc(f.name)}</a>`).join('');
  if (act && (s.up.uid === me || isOwner)) {
    act.innerHTML = `<a class="btn" href="#design-up-${esc(s.up.sid)}">Edit</a>${s.up.uid === me ? `<button class="btn ghost" id="vtog">${s.up.priv ? 'Make public' : 'Make private'}</button>` : ''}<button class="btn ghost danger" id="del">Delete</button>${s.up.priv ? '<span class="small">Private · only you can see this session.</span>' : ''}`;
    const vt = $('#vtog');
    if (vt) vt.onclick = async () => { vt.disabled = true; vt.textContent = 'Moving…'; try { await setVis(s, !s.up.priv); } catch (e) { vt.disabled = false; vt.textContent = s.up.priv ? 'Make public' : 'Make private'; alert0('Could not change it: ' + errText(e)); } };
    if (isOwner && !s.up.priv) {
      const v = G.verified.has(s.up.uid);
      act.insertAdjacentHTML('beforeend', `<button class="btn ${v ? 'ghost' : 'pri'}" id="ver">${v ? 'Remove verified badge' : '✓ Verify this coach'}</button>`);
      $('#ver').onclick = async () => {
        const b = $('#ver'); b.disabled = true;
        try {
          if (v) await db.doc('ver/' + s.up.uid).delete();
          else await db.doc('ver/' + s.up.uid).set({name: s.author || '', at: Date.now()});
        } catch (e) { b.disabled = false; alert0('Could not change verification: ' + errText(e)); }
      };
    }
    $('#del').onclick = () => confirmBox(s.up.priv ? `Delete "${s.title}" from your library? This can't be undone.` : `Delete "${s.title}" from the program for every coach? This can't be undone.`, async () => {
      try { await db.doc(spath(s.up.uid, s.up.sid, s.up.priv)).delete(); location.hash = s.up.priv ? 'library' : 'home'; }
      catch (e) { alert0('Could not delete: ' + errText(e)); }
    });
  }
  if (by) {
    let name = '';
    try { const ps = user ? await user.profiles([s.up.uid]) : {}; name = (ps[s.up.uid] && ps[s.up.uid].name) || ''; } catch (e) {}
    by.innerHTML = (s.up.priv ? esc(s.author || 'You') : `<a href="#coach-${esc(s.up.uid)}">${esc(s.author || (s.up.uid === me ? 'You' : name || 'A coach'))}</a>`) + (s.at ? ' · ' + new Date(s.at).toLocaleDateString() : '');
  }
};
function confirmBox(text, onYes) {
  const d = document.createElement('div');
  d.className = 'modal'; d.innerHTML = `<div class="mbox" role="dialog" aria-modal="true"><p></p><div class="row"><button class="btn danger" id="myes">Delete</button><button class="btn ghost" id="mno">Cancel</button></div></div>`;
  d.querySelector('p').textContent = text;
  document.body.appendChild(d);
  const close = () => d.remove();
  d.querySelector('#mno').onclick = close;
  d.onclick = e => { if (e.target === d) close(); };
  d.querySelector('#myes').onclick = () => { close(); onYes(); };
  d.querySelector('#mno').focus();
}
function alert0(t) { const a = $('#upact'); if (a) { const p = document.createElement('p'); p.className = 'warn'; p.textContent = t; a.appendChild(p); } }

/* ---------- Verification requests ---------- */
let vEl = null;
function vRefresh() {
  const b = document.querySelector('nav.views a[href="#design"]');
  if (b) { let n = b.querySelector('.nbadge'); if (isOwner && reqs.length) { if (!n) { n = document.createElement('span'); n.className = 'nbadge'; b.appendChild(n); } n.textContent = reqs.length; n.title = reqs.length + ' verification request' + (reqs.length > 1 ? 's' : ''); } else if (n) n.remove(); }
  if (vEl && vEl.isConnected) vCard(vEl);
}
function vCard(el) {
  vEl = el;
  if (!db || !me) { el.innerHTML = ''; return; }
  const when = t => t ? new Date(t).toLocaleDateString() : '';
  let h = '';
  if (isOwner) {
    const vs = Object.entries(G.verInfo).sort((a, b) => b[1].at - a[1].at);
    h += `<section class="upcard vreq"><h2>Verification requests ${reqs.length ? `<span class="nbadge">${reqs.length}</span>` : ''}</h2>${reqs.length ? `<ul class="dzlist">${reqs.map(r => `<li><div><b>${esc(r.name || 'A coach')}</b><span>${esc(r.about || 'No details given')}${r.at ? ' · ' + esc(when(r.at)) : ''}</span></div><span class="dzbarb"><button class="btn pri" data-vok="${esc(r.uid)}">Approve</button><button class="btn ghost danger" data-vno="${esc(r.uid)}">Decline</button></span></li>`).join('')}</ul>` : '<p class="small">No requests waiting.</p>'}
      ${G.hidden.size ? `<details class="vlist"><summary>Deleted program sessions (${G.hidden.size})</summary><ul class="dzlist">${[...G.hidden].map(id => { const x = G.sessions.find(y => y.id === id); return `<li><div><b>${esc(x ? x.title : id)}</b><span>${x ? esc(A.topic(x.topic).name) : ''}</span></div><button class="btn ghost" data-vres="${esc(id)}">Restore</button></li>`; }).join('')}</ul></details>` : ''}
      <details class="vlist"><summary>Verified coaches (${vs.length})</summary>${vs.length ? `<ul class="dzlist">${vs.map(([uid, v]) => `<li><div><b>${esc(v.name || 'A coach')}</b><span>Verified ${esc(when(v.at))}</span></div><button class="btn ghost danger" data-vrm="${esc(uid)}">Remove</button></li>`).join('')}</ul>` : '<p class="small">None yet.</p>'}</details></section>`;
  }
  const isV = G.verified.has(me);
  let name = ''; try { name = localStorage.getItem('gkCoachName') || ''; } catch (e) {}
  const form = `<div class="ugrid"><label>Your name<input id="vname" maxlength="80" value="${esc((myReq && myReq.name) || name)}" autocomplete="name"></label><label class="wide">About you<textarea id="vabout" rows="2" maxlength="500" placeholder="Club, role, licences (e.g. US Soccer GK C), years coaching goalkeepers">${esc((myReq && myReq.about) || '')}</textarea></label></div><div class="row"><button class="btn pri" id="vsend">Request verification</button><span class="status" id="vst" role="status"></span></div>`;
  if (isOwner && !isV) h += `<section class="upcard"><h2>Your own coach sessions</h2><p class="small">Sessions you publish through Design or Upload count as coach sessions. Verify yourself so they carry the badge too.</p><div class="row"><button class="btn" id="vself">✓ Verify myself</button></div></section>`;
  else if (!isOwner) h += `<section class="upcard"><h2>Verified coach</h2>${isV ? '<p>✓ You\'re a verified coach. Every session you publish shows the <b>Verified coach</b> badge automatically.</p>'
    : myReq && myReq.status === 'pending' ? `<p>Request sent ${esc(when(myReq.at))}. Once it's approved, all your sessions, past and future, get the <b>Verified coach</b> badge automatically.</p><div class="row"><button class="btn ghost" id="vwd">Withdraw request</button><span class="status" id="vst" role="status"></span></div>`
    : `<p class="small">${myReq && myReq.status === 'declined' ? 'Your last request wasn\'t approved. You can add more detail and ask again.' : 'Verified coaches get a badge on every session they publish, and coaches can filter the library to verified sessions only. Tell us a bit about yourself and ask to be verified.'}</p>${form}`}</section>`;
  el.innerHTML = h;
  const st = (t, bad) => { const s = el.querySelector('#vst'); if (s) { s.textContent = t; s.classList.toggle('bad', !!bad); } };
  const send = el.querySelector('#vsend');
  if (send) send.onclick = async () => {
    const n = el.querySelector('#vname').value.trim(), ab = el.querySelector('#vabout').value.trim();
    if (!n) return st('Add your name first.', true);
    send.disabled = true; st('Sending…');
    try { await db.doc('req/' + me).set({name: n.slice(0, 80), about: ab.slice(0, 500), at: Date.now(), status: 'pending'}); try { localStorage.setItem('gkCoachName', n.slice(0, 80)); } catch (e) {} }
    catch (e) { send.disabled = false; st('Could not send: ' + errText(e), true); }
  };
  const vs0 = el.querySelector('#vself');
  if (vs0) vs0.onclick = async () => { vs0.disabled = true; let n = ''; try { n = localStorage.getItem('gkCoachName') || ''; } catch (e) {} try { await db.doc('ver/' + me).set({name: n || 'Program owner', at: Date.now()}); } catch (e) { vs0.disabled = false; } };
  const wd = el.querySelector('#vwd');
  if (wd) wd.onclick = async () => { wd.disabled = true; try { await db.doc('req/' + me).delete(); } catch (e) { wd.disabled = false; st('Could not withdraw: ' + errText(e), true); } };
  el.querySelectorAll('[data-vok]').forEach(b => b.onclick = async () => {
    const r = reqs.find(x => x.uid === b.dataset.vok); if (!r) return; b.disabled = true;
    try { await db.doc('ver/' + r.uid).set({name: r.name, at: Date.now()}); await db.doc('req/' + r.uid).delete(); } catch (e) { b.disabled = false; b.textContent = 'Failed, try again'; }
  });
  el.querySelectorAll('[data-vno]').forEach(b => b.onclick = async () => {
    const r = reqs.find(x => x.uid === b.dataset.vno); if (!r) return; b.disabled = true;
    try { await db.doc('req/' + r.uid).set({name: r.name, about: r.about, at: r.at, status: 'declined'}); } catch (e) { b.disabled = false; b.textContent = 'Failed, try again'; }
  });
  el.querySelectorAll('[data-vres]').forEach(b => b.onclick = async () => { b.disabled = true; try { await db.doc('hide/' + b.dataset.vres).delete(); } catch (e) { b.disabled = false; } });
  el.querySelectorAll('[data-vrm]').forEach(b => b.onclick = async () => { b.disabled = true; try { await db.doc('ver/' + b.dataset.vrm).delete(); } catch (e) { b.disabled = false; } });
}

/* ---------- Public or private ---------- */
function visHTML(id, priv) {
  return `<fieldset class="vis" id="${id}"><legend>Who can see it</legend>
   <label class="visopt"><input type="radio" name="${id}" value="pub" ${priv ? '' : 'checked'}><span><b>Public</b><small>Goes live in the program for every coach</small></span></label>
   <label class="visopt"><input type="radio" name="${id}" value="priv" ${priv ? 'checked' : ''}><span><b>Private</b><small>Only in your library. Only you can see it</small></span></label></fieldset>`;
}
function bindVis(id, on) { document.querySelectorAll(`#${id} input`).forEach(r => r.onchange = () => on(r.value === 'priv')); }
async function setVis(s, priv) {
  if (s.up.uid !== me) throw new Error('Only the coach who made this session can change who sees it.');
  if (!priv) await db.doc('lib/' + me).set({at: Date.now()});
  await db.doc(spath(me, s.up.sid, priv)).set({s: clean(Object.assign({}, s)), files: s.up.files, at: s.at || Date.now(), edited: Date.now()});
  await db.doc(spath(me, s.up.sid, !priv)).delete();
}

/* ---------- My library ---------- */
let libF = 'all';
function libView(tid) {
  const v = $('#view');
  if (!ready) { v.innerHTML = msg('My library', 'Connecting…'); setTimeout(() => { if (location.hash.startsWith('#library')) libView(tid); }, 400); return; }
  if (!db || !me) { v.innerHTML = msg('My library', 'Sign in to keep your own library of sessions, public or private.', '<p><button class="btn pri" onclick="window.GKSignIn && GKSignIn()">Sign in or create an account</button></p>'); return; }
  const t = tid ? G.topics.find(x => x.id === tid) : null;
  if (tid && !t) { location.replace('#library'); return; }
  const pub = G.community.filter(x => x.up.uid === me), all = pub.concat(G.mine).sort((a, b) => (b.at || 0) - (a.at || 0));
  const list = all.filter(x => libF === 'all' || (libF === 'priv') === !!x.up.priv);
  const L = Object.entries(G.levels);
  // Same layout as the topics page: topic chips and filter chips in the header, then topic tiles, or one topic's sessions by level.
  const tchips = [[null, 'All topics'], ...G.topics.map(x => [x.id, x.name])].map(([id, nm]) => `<a class="chip" href="#library${id ? '-' + id : ''}" aria-pressed="${(t ? t.id : null) === id}">${esc(nm)}</a>`).join('');
  const chip = (k, txt, n) => `<button class="chip" data-lf="${k}" aria-pressed="${libF === k}">${txt} <span class="small">${n}</span></button>`;
  const item = s => `<div class="libcard">${A.card(s)}<span class="libb">${s.up.priv ? '<em class="vtag priv libpriv">Private</em>' : '<em class="vtag libpriv">Public</em>'}<a class="btn sm" href="#design-up-${esc(s.up.sid)}">Edit</a><button class="btn ghost sm" data-lv="${esc(s.up.sid)}">${s.up.priv ? 'Make public' : 'Make private'}</button></span></div>`;
  let body;
  if (!all.length) body = `<div class="empty"><p>No sessions yet. Design one and it lands here.</p><p><a class="btn pri" href="#design-new">Design a session</a></p></div>`;
  else if (!t) body = `<div class="tiles">${G.topics.map(x => {
      const ss = list.filter(s => s.topic === x.id), cnt = L.map(([k, lv]) => `<span style="--lc:var(--${k.toLowerCase()})"><i></i>${esc(lv.name)} <b>${ss.filter(s => s.level === k).length}</b></span>`).join('');
      return `<a class="tile" href="#library-${x.id}" style="--tc:${x.color}"><div class="tt"><h2>${esc(x.name)}</h2><span class="tn">${ss.length} session${ss.length === 1 ? '' : 's'}</span></div><p>${esc(x.subs)}</p><div class="tcount">${cnt}</div></a>`;
    }).join('')}</div>`;
  else {
    const P = list.filter(s => s.topic === t.id);
    body = `<div class="tphead" style="--tc:${t.color}"><h2>${esc(t.name)}</h2><p>${esc(t.subs)}</p></div>` + (P.length ? L.map(([k, lv]) => {
      const ss = P.filter(s => s.level === k);
      return `<section class="lvsec" style="--lc:var(--${k.toLowerCase()})"><h3>${esc(lv.name)} <span>${ss.length}</span></h3>${ss.length ? `<div class="slist">${ss.map(item).join('')}</div>` : '<div class="empty">None yet.</div>'}</section>`;
    }).join('') : `<div class="empty"><p>${libF === 'all' ? 'No ' + esc(t.name) + ' sessions in your library yet.' : 'Nothing here with this filter.'}</p><p><a class="btn pri" href="#design-new">Design a session</a></p></div>`);
  }
  v.innerHTML = `<section class="hero${t ? ' compact' : ''}"><div class="wrap"><h1>My library</h1>
     <p>Every session you've made. Public sessions are live in the program for every coach. Private ones stay here, and only you can see them.</p>
     <div class="filters tfil">${tchips}</div>
     <div class="filters">${t ? '<a href="#library" class="backbtn" aria-label="Back to all topics">←</a>' : ''}${chip('all', 'All', all.length)}${chip('pub', 'Public', pub.length)}${chip('priv', 'Private', G.mine.length)}
     <a class="chip libnew" href="#design-new">+ Design a session</a><a class="chip" href="#design">My drafts</a></div></div></section>
   <div class="wrap lib" id="mx">${body}<p class="status" id="libst" role="status"></p></div>`;
  v.querySelectorAll('[data-lf]').forEach(b => b.onclick = () => { libF = b.dataset.lf; libView(tid); });
  v.querySelectorAll('[data-lv]').forEach(b => b.onclick = async () => {
    const s = findUp(b.dataset.lv); if (!s) return;
    b.disabled = true; b.textContent = 'Moving…';
    try { await setVis(s, !s.up.priv); } catch (e) { b.disabled = false; b.textContent = s.up.priv ? 'Make public' : 'Make private'; setStatus('libst', 'Could not change it: ' + errText(e), true); }
  });
}
G.views.library = libView;

/* ---------- Extra rules when the notes were written from a video ---------- */
const VIDEO_RULES = `
These notes were written by an AI that watched a video. Extra rules:
- Every drill in the notes becomes its own block, in order. Do not merge, skip or shorten drills. Ignore the "Camera:" lines (they only helped the AI work out positions).
- The notes give positions as (x, y) on the SAME grid as the diagram language below. Put every player, goal, mannequin, pole and cone at exactly those coordinates. Do not move them for looks.
- Keep each activity to 3-5 steps. One step = one ball action (pass, shot, cross, throw, dribble) plus what the goalkeeper does in response, in the same step. Do NOT make separate steps for goalkeeper reactions such as "GK sets", "GK saves", "GK recovers"; fold them into the step of the ball they react to.
- Give letters (A, B, C…) only to ball actions, and draw exactly one arrow per letter from the player who plays the ball to where it goes. Only add a "g" goalkeeper arrow when the goalkeeper clearly moves to a new spot, and give it the same letter as the step it belongs to.
- Draw only the servers and attackers who play the ball in that activity.
- Optional progressions, variations and "if…then" choices go in "reps", not in the steps.
- Where the notes say "unclear", leave that detail out rather than guessing.`;

/* ---------- Shared store API for the session designer ---------- */
// Design a session > From photos or files: read up to 6 pages/photos (images or PDFs) and draft a session from them.
async function draftFromFiles(files, hint, onStatus) {
  if (!sample) throw new Error('AI drafting is not available here.');
  const imgs = [], texts = [];
  for (const f of files) {
    if (imgs.length >= 6) break;
    onStatus && onStatus('Reading ' + f.name + '…');
    if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) { const r = await readPdf(f, 6 - imgs.length); imgs.push(...r.images); if (r.text) texts.push(r.text); }
    else imgs.push(await readImage(f));
  }
  if (!imgs.length) throw new Error('Could not read any pages from those files.');
  onStatus && onStatus('AI is reading ' + (imgs.length === 1 ? 'the page' : 'all ' + imgs.length + ' pages') + '…');
  const r = await sample(buildPrompt(texts.join('\n\n'), hint || {}) + (imgs.length > 1 ? '\nThe pictures are pages or photos of ONE session, in order. Combine them into a single session.' : ''),
    {modelTier: 'complex', images: imgs, onText: ({text}) => onStatus && text && onStatus('AI is writing the session… ' + text.length.toLocaleString() + ' characters')});
  if (r.truncated) throw new Error('The answer was cut off. Try fewer pages.');
  return clean(parseJSON(r.text));
}
async function draftFromNotes(notes, prev, opts = {}) {
  const p = `You help a youth goalkeeper coach design a training session for a club goalkeeper program website. The coach typed rough notes. Turn them into a complete, practical session in the format below.
Rules:
- Build exactly what the coach describes: their drills, distances, servers and sequence. Keep their wording where it works. You may tidy the order, split actions into steps, and add short, standard goalkeeping coaching points that fit the drill when the coach gives none.
- Each activity becomes one block in tech.progs (usually 2-3). If the notes describe a game-like or multi-situational activity in goal, put it in "game"; otherwise "game" is null.
- When the notes are split into a TECHNICAL section and an IN GOAL section, the TECHNICAL section goes only in tech.progs and the IN GOAL section only in "game". Do not move activities between them.
- Steps: one action per step. If the diagram uses step letters, start each step with the letter then " — ".
- Draw a diagram for every block that matches the steps exactly: same players, positions and arrows with the same letters.${opts.video ? VIDEO_RULES : ''}

${DSL}

${SCHEMA}
Also allowed: "warm": {"id": one of ${G.warmups.map(w => '"' + w.id + '"').join(', ')}, "note": "twist"} or null, "end": {"name": "end of session game", "min": "", "setup": "", "seq": [], "reps": "", "score": "", "cp": [], "dg": ""} or null, "easier": "", "harder": "".` +
  (prev ? `\n\nCurrent session:\n${JSON.stringify(prev)}\n\nThe coach asks: <<<${notes.slice(0, 2000)}>>>\nReturn the full updated JSON. Change only what the coach asked for.` : `\n\nCoach's notes:\n<<<${notes.slice(0, opts.video ? 24000 : 9000)}>>>`);
  const r = await sample(p, {modelTier: 'complex'});
  if (r.truncated) throw new Error('The answer was cut off. Try shorter notes.');
  const out = clean(parseJSON(r.text));
  if (opts.video) tidyDiagrams(out);
  return out;
}
// Diagram tidy-up after an AI draft: arrows that start next to a player start exactly on that player and are linked to them,
// goalkeeper moves are linked to the goalkeeper, nothing sits off the pitch, and a goal is drawn when none is.
function fixDg(dg) {
  if (typeof dg !== 'string' || !dg.trim()) return dg;
  const cmds = dg.split(';').map(c => c.trim()).filter(Boolean), people = [];
  const num = v => Math.round(Math.max(-40, Math.min(105, +v)) * 10) / 10;
  const out = cmds.map(c => {
    const w = c.split(/\s+/), k = w[0];
    if (/^[KSAD]$/.test(k) && w.length >= 3 && isFinite(w[1]) && isFinite(w[2])) {
      w[1] = num(w[1]); w[2] = num(w[2]);
      people.push({kind: k, x: +w[1], y: +w[2], label: (w[3] && w[3][0] !== '.' ? w[3] : '') || (k === 'K' ? 'GK' : '')});
    } else if (/^[CO PMHBNQT]$/.test(k) && w.length >= 3 && isFinite(w[1]) && isFinite(w[2])) { w[1] = num(w[1]); w[2] = num(w[2]); }
    return w;
  });
  const near = (x, y, r, only) => { let best = null, bd = r; for (const p of people) { if (only && p.kind !== only) continue; const d = Math.hypot(p.x - x, p.y - y); if (d <= bd) { bd = d; best = p; } } return best; };
  for (const w of out) {
    if (!/^[pshrgd]$/.test(w[0]) || w.length < 5 || ![1, 2, 3, 4].every(i => isFinite(w[i]))) continue;
    for (const i of [1, 2, 3, 4]) w[i] = num(w[i]);
    const at = w.findIndex((x, i) => i > 4 && /^@/.test(x));
    let who = at > 0 ? people.find(p => p.label && '@' + p.label === w[at]) : null;
    if (!who) who = w[0] === 'g' ? near(+w[1], +w[2], 5, 'K') : near(+w[1], +w[2], 3);
    if (!who || !who.label) continue;
    if (Math.hypot(who.x - w[1], who.y - w[2]) <= 4) { w[1] = who.x; w[2] = who.y; }
    if (at < 0) w.push('@' + who.label);
  }
  const s = out.map(w => w.join(' '));
  if (people.some(p => p.kind === 'K') && !s.some(c => /^(G|F|FULL|N|L)\b/.test(c))) s.unshift('G');   // a keeper with nothing to defend: draw the goal
  return s.join(';');
}
function tidyDiagrams(x) {
  try { [...((x.tech && x.tech.progs) || []), x.game, x.end].forEach(b => { if (b && b.dg) b.dg = fixDg(b.dg); }); } catch (e) {}
}
window.GKStore = {
  get ready() { return ready; }, get db() { return db; }, get me() { return me; }, get isAdmin() { return isAdmin; }, get isOwner() { return isOwner; }, get canWrite() { return canWrite; }, get hasClaude() { return !!sample; },
  clean, dgs, errText, rid, draftFromNotes, draftFromFiles, vCard,
  visHTML, bindVis, findUp,
  async publish(session, pub, priv) {
    const uid = pub ? pub.uid : me, sid = pub ? pub.sid : rid();
    priv = !!priv && uid === me;
    if (!priv) await db.doc('lib/' + uid).set({at: Date.now()});
    await db.doc(spath(uid, sid, priv)).set({s: clean(session), files: pub ? pub.files : [], at: pub ? pub.at : Date.now(), edited: Date.now()});
    if (pub && !!pub.priv !== priv) await db.doc(spath(uid, sid, !!pub.priv)).delete();
    return sid;
  }
};
}

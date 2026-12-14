{
/* Session designer: build a session in the app, keep private drafts, publish to the program. */
const G = window.GK, A = window.GKapp, esc = A.esc;
const $ = s => document.querySelector(s);
const S = () => window.GKStore;
const TOPICS = G.topics.map(t => t.id);
const LBL = ['', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', '1', '2', '3', '4', '5'];
const blk = (name, game) => Object.assign({name, min: '', setup: '', seq: [''], reps: '', cp: [''], dg: 'G'}, game ? {score: ''} : {});
const savedName = () => { let n = ''; try { n = localStorage.getItem('gkCoachName') || ''; } catch (e) {} const u = window.GKAuth && window.GKAuth.user; return n || (u && u.displayName) || ''; };
const blank = (fmt) => ({author: savedName(), fmt: fmt === 'one' ? 'one' : '', title: '', topic: '', level: '', subs: [], moment: '', objective: '', equip: '', source: '', tech: {min: '', progs: [blk('Activity 1')]}, game: null, noGame: '', end: null, warm: null, dist: '', q: [], easier: '', harder: ''});
let D = {priv: false, s: null, draftId: null, pub: null, tab: 'build', drafts: [], sub: null, saveT: null, busy: false, arg: null};

/* ---------- helpers ---------- */
const get = (o, p) => p.split('.').reduce((a, k) => a == null ? a : a[k], o);
function set(o, p, v) { const ks = p.split('.'), last = ks.pop(); const t = ks.reduce((a, k) => a[k], o); t[last] = v; }
const splitStep = s => { const m = /^([A-H]|\d)\s*[—–-]\s*(.*)$/.exec(s || ''); return m ? [m[1], m[2]] : ['', s || '']; };
function fromStore(raw) {
  const c = S().clean(raw);
  if (!raw || !TOPICS.includes(raw.topic)) c.topic = '';
  if (!raw || !/^[BAE]$/.test(raw.level || '')) c.level = '';
  if (!raw || !raw.title) c.title = '';
  for (const b of c.tech.progs.concat(c.game ? [c.game] : [], c.end ? [c.end] : [])) { if (!b.seq.length) b.seq = ['']; if (!b.cp.length) b.cp = ['']; if (!b.dg) b.dg = 'G'; }
  return c;
}
function msg(h, p, extra = '') { return `<div class="wrap page up dz"><h1>${h}</h1><p>${p}</p>${extra}</div>`; }
const TAGS = ['Set position', 'Ready position', 'Footwork', 'Shuffle', 'Cross-step', 'Drop step', 'Recovery', 'Recovery run', 'Handling', 'Basket catch', 'W catch', 'Contour catch', 'Scoop', 'High catch', 'Low catch', 'Catch vs parry', 'Parry', 'Parry wide', 'Tip over', 'Tip around the post', 'Punch', 'One-fist punch', 'Two-fist punch', 'Positioning', 'Angle play', 'Ball line', 'Near post', 'Far post', 'Starting position', 'Shot stopping', 'Reaction saves', 'Second saves', 'Rebounds', 'Low dive', 'Mid dive', 'High dive', 'Collapse dive', 'Power dive', 'Set-step-dive', 'Landing', 'Getting up', 'Diving', 'Footwork into dive', '1v1', 'Block save', 'Spread', 'Smother', 'Approach', 'Delay', 'Close down', 'Through balls', 'Breakaways', 'Defending the space', 'Sweeper keeper', 'Starting depth', 'Crosses', 'Crossing', 'Claim', 'Take-off', 'Traffic', 'Cutbacks', 'Intercept', 'Deflections', 'Decision making', 'Communication', 'Organisation', 'Commanding the box', 'Set pieces', 'Corners', 'Distribution', 'Roll out', 'Overarm throw', 'Javelin throw', 'Goal kick', 'Drop kick', 'Half volley', 'Punt', 'Passing', 'Back pass', 'First touch', 'Playing out from the back', 'Counter-attack', 'Speed of play', 'Agility', 'Reaction speed', 'Bubble shots', 'Volleys', 'Penalties', 'Concentration', 'Game situations', 'Live play'];
function tagSug() {
  const box = $('#dztagsug'), inp = $('#dztags'); if (!box || !inp || !D.s) return;
  const parts = inp.value.split(','), frag = parts[parts.length - 1].trim().toLowerCase();
  if (!frag) { box.innerHTML = ''; return; }
  const t = G.topics.find(x => x.id === D.s.topic);
  const topicWords = t ? t.subs.toLowerCase() + ' ' + t.name.toLowerCase() : '';
  const have = new Set(parts.slice(0, -1).map(x => x.trim().toLowerCase()));
  const score = x => { const l = x.toLowerCase(); return (l.startsWith(frag) ? 0 : l.split(/[\s-]/).some(w => w.startsWith(frag)) ? 1 : 2) - (topicWords.includes(l.split(' ')[0]) ? 0.5 : 0); };
  const list = TAGS.filter(x => x.toLowerCase().includes(frag) && !have.has(x.toLowerCase()) && x.toLowerCase() !== frag).sort((a, b) => score(a) - score(b) || a.localeCompare(b)).slice(0, 8);
  box.innerHTML = list.map(x => `<button type="button" class="tagchip">+ ${esc(x)}</button>`).join('');
  box.querySelectorAll('.tagchip').forEach((b, i) => {
    b.onpointerdown = e => e.preventDefault();
    b.onclick = () => {
      const keep = parts.slice(0, -1).map(x => x.trim()).filter(Boolean);
      if (keep.length >= 8) return;
      inp.value = keep.concat(list[i]).join(', ') + ', ';
      D.s.subs = keep.concat(list[i]).slice(0, 8);
      tagSug(); scheduleSave(); inp.focus();
    };
  });
}
function status(t, bad) { const el = $('#dzstatus'); if (el) { el.textContent = t; el.classList.toggle('bad', !!bad); } }

/* ---------- drafts (private to each coach) ---------- */
function subDrafts() {
  const st = S(); if (D.sub || !st.db || !st.me) return;
  D.sub = st.db.collection('data/users/' + st.me).onSnapshot(snap => {
    D.drafts = snap.docs.map(d => { const v = d.data() || {}; return {id: d.id, title: typeof (v.s && v.s.title) === 'string' ? v.s.title.slice(0, 120) : '', at: +v.at || 0, raw: v.s, pub: v.pub && typeof v.pub.sid === 'string' ? {sid: v.pub.sid, uid: String(v.pub.uid || ''), priv: !!v.pub.priv} : null, priv: !!v.priv}; }).sort((a, b) => b.at - a.at);
    if ((location.hash.slice(1) || '') === 'design' && !D.s) landing();
  }, () => {});
}
function scheduleSave() {
  clearTimeout(D.saveT);
  status('Unsaved changes…');
  D.saveT = setTimeout(saveDraft, 1200);
}
async function saveDraft() {
  clearTimeout(D.saveT);
  const st = S(); if (!st.db || !st.me || !D.s) return;
  if (!D.draftId) { D.draftId = st.rid(); history.replaceState(null, '', '#design-d-' + D.draftId); }
  try {
    await st.db.collection('data/users/' + st.me).doc(D.draftId).set({s: JSON.parse(JSON.stringify(D.s)), at: Date.now(), pub: D.pub ? {sid: D.pub.sid, uid: D.pub.uid, priv: !!D.pub.priv} : null, priv: !!D.priv});
    status('Draft saved · only you can see it');
  } catch (e) { status('Could not save the draft: ' + st.errText(e), true); }
}

/* ---------- routing ---------- */
G.views.design = (arg) => {
  const v = $('#view'), st = S();
  D.arg = arg;
  if (!st || !st.ready) { v.innerHTML = msg('Design a session', 'Connecting…'); setTimeout(() => { if (D.arg === arg && location.hash.slice(1).startsWith('design')) G.views.design(arg); }, 400); return; }
  if (!st.db || !st.me) { v.innerHTML = msg('Design a session', 'Sign in to design sessions, save drafts and publish them for every coach.', '<p><button class="btn pri" onclick="window.GKSignIn && GKSignIn()">Sign in or create an account</button></p>'); return; }
  subDrafts();
  if (!arg) {
    if (G.designPreload) { const p = G.designPreload; G.designPreload = null; const f = fromStore(p); if (!f.author) f.author = savedName(); startEdit(f, null, null); return; }
    if (D.s && D.saveT) saveDraft();
    D.s = null; return landing();
  }
  if (arg === 'new' || arg === 'new-one' || arg === 'new-group') { startEdit(blank(arg === 'new-one' ? 'one' : arg === 'new-group' ? '' : G.newFmt), null, null); return; }
  if (arg.startsWith('d-')) {
    const id = arg.slice(2);
    if (D.s && D.draftId === id) return editor();
    const d = D.drafts.find(x => x.id === id);
    if (!d) { v.innerHTML = msg('Design a session', 'Loading your draft…'); return retry(arg); }
    return startEdit(fromStore(d.raw), id, d.pub ? Object.assign({}, d.pub, pubInfo(d.pub.sid)) : null, d.priv);
  }
  if (arg.startsWith('up-')) {
    const sid = arg.slice(3), s = st.findUp(sid);
    if (!s) { v.innerHTML = msg('Edit a coach session', 'Loading that session… <a href="#group">Back to all sessions</a>'); return retry(arg); }
    if (s.up.uid !== st.me && !st.isOwner) { v.innerHTML = msg('Edit a coach session', 'Only the coach who added this session, or the program owner, can edit it.'); return; }
    if (D.s && D.pub && D.pub.sid === sid) return editor();
    const existing = D.drafts.find(x => x.pub && x.pub.sid === sid);
    const copy = JSON.parse(JSON.stringify(existing ? existing.raw : s)); ['id', 'up', 'at', 'n'].forEach(k => delete copy[k]);
    return startEdit(fromStore(copy), existing ? existing.id : null, {sid, uid: s.up.uid, files: s.up.files, at: s.at, priv: !!s.up.priv}, existing ? existing.priv : !!s.up.priv);
  }
  if (arg.startsWith('copy-')) {
    const src = A.ALL().find(x => x.id === arg.slice(5));
    if (!src) { v.innerHTML = msg('Design a session', 'Loading…'); return retry(arg); }
    const copy = JSON.parse(JSON.stringify(src)); ['id', 'up', 'at', 'n', 'concept'].forEach(k => delete copy[k]);
    const ov = (G.ovr && G.ovr[src.id]) || {};
    copy.tech.progs.forEach((b, j) => { if (ov['p' + j]) b.dg = ov['p' + j]; });
    if (copy.game && ov.g) copy.game.dg = ov.g;
    copy.title = 'Copy of ' + src.title; copy.source = 'Based on "' + src.title + '"'; copy.author = savedName();
    return startEdit(fromStore(copy), null, null);
  }
  landing();
};
const pubInfo = sid => { const s = S().findUp(sid); return s ? {files: s.up.files, at: s.at, priv: !!s.up.priv} : {files: [], at: Date.now()}; };
let tries = 0;
function retry(arg) { if (++tries > 25) { tries = 0; return; } setTimeout(() => { if (D.arg === arg && location.hash.slice(1) === 'design-' + arg) G.views.design(arg); }, 500); }
function startEdit(s, draftId, pub, priv) { tries = 0; D.s = s; D.draftId = draftId; D.pub = pub; D.priv = !!priv; D.tab = 'build'; editor(); }
if (/^#design/.test(location.hash)) setTimeout(() => A.route(), 0);
addEventListener('hashchange', () => { if (D.s && D.saveT && !location.hash.startsWith('#design-d-' + D.draftId)) saveDraft(); });

/* ---------- landing ---------- */
function landing() {
  const st = S(), mine = (G.community || []).filter(x => x.up.uid === st.me).concat(G.mine || []).sort((a, b) => (b.at || 0) - (a.at || 0));
  const all = A.ALL().filter(x => !x.concept);
  $('#view').innerHTML = `<div class="wrap page up dz">
   <h1>Design a session</h1>
   <p>Build a session right here: the warm-up, technical progressions with diagrams, and the in-goal block. Drafts save automatically and only you can see them until you publish.</p>
   <section class="upcard"><h2>Start something new</h2>
    <div class="row"><a class="btn pri" href="#design-new">Blank session</a>${st.hasClaude && st.me ? '<button class="btn" id="dzfileopen" aria-expanded="false" aria-controls="dzfile">From photos or files</button>' : ''}${window.GKVideo && st.me ? '<button class="btn" id="dzvidopen" aria-expanded="false" aria-controls="dzvid">From a video</button>' : ''}</div>${(st.hasClaude || window.GKVideo) && st.me ? pvBox() : ''}
    ${st.hasClaude && st.me ? `<div class="dzvid" id="dzfile" hidden><p class="small">Add photos or PDFs of a session plan: printed sheets, handwritten notes, whiteboard drawings or screenshots. Up to 6 pages in all, in order. AI reads them and drafts the session with diagrams for you to check and edit.</p>
     <label class="btn ghost dzpick">Choose photos or files<input id="dzfiles" type="file" accept="image/*,application/pdf" multiple hidden></label>
     <ul class="dzflist" id="dzflist"></ul>
     <label class="sr" for="dzfnote">Notes for the AI</label><input id="dzfnote" placeholder="Optional: e.g. U12 group, skip the warm-up, add coaching points">
     <div class="row"><button class="btn pri" id="dzfgo" disabled>Build session</button><span class="status" id="dzfst" role="status"></span></div></div>` : ''}
    ${window.GKVideo && st.me ? `<div class="dzvid" id="dzvid" hidden><p class="small">Use a video of a goalkeeper session from YouTube, Instagram, TikTok, Facebook or your phone. AI watches it, writes up the drills, then drafts the whole session with diagrams for you to check and edit.</p>
     <label class="sr" for="dzyt">Video link</label><input id="dzyt" type="url" inputmode="url" placeholder="Paste a link: YouTube, Instagram, TikTok, Facebook…">
     <p class="small dzythelp" id="dzythelp" hidden></p>
     <div class="dzor"><span>or</span></div>
     <div class="rowf"><label class="btn ghost">Upload video files<input id="dzytfile" type="file" accept="video/*" multiple hidden></label><span class="small" id="dzytfname">Up to 4 videos of one session, in order. Each up to 10 minutes and 200 MB, saved from Instagram, TikTok, Facebook or your camera roll.</span></div>
     <ul class="dzflist" id="dzytlist"></ul>
     <p class="small dzyrights">Only use videos you made or have permission to use.</p>
     <label class="sr" for="dzytnote">Anything to change</label><input id="dzytnote" placeholder="Optional: e.g. only the first two drills, or make it for U12s">
     <div class="row"><button class="btn pri" id="dzytgo">Watch the video</button><span class="status" id="dzytst" role="status"></span></div>
     <div id="dzytrev" hidden><label for="dzytnotes"><b>What the AI saw</b> <span class="small">Check it against the video and fix anything wrong (who serves, where people stand, what happens) before it builds the session. Positions are in yards: (sideways from the centre of the goal, out from the goal line).</span></label><textarea id="dzytnotes" rows="14"></textarea><div class="row"><button class="btn pri" id="dzytbuild">Build the session</button><button class="btn ghost" id="dzytagain">Watch again</button></div></div></div>` : ''}
    <div class="cpsearch"><label for="dzq"><b>Copy an existing session and adapt it</b></label>
     <div class="cpbox"><input id="dzq" type="search" placeholder="Start typing a session, topic, drill or coach…" autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="dzres">
     <ul class="cpdrop" id="dzres" role="listbox" hidden></ul></div></div>
   </section>
   <section class="upcard"><h2>My drafts</h2>${D.drafts.length ? `<ul class="dzlist">${D.drafts.map(d => `<li><a href="#design-d-${esc(d.id)}"><b>${esc(d.title || 'Untitled draft')}</b><span>${d.pub ? 'Unsaved edits to a published session · ' : ''}${d.at ? new Date(d.at).toLocaleString([], {dateStyle: 'medium', timeStyle: 'short'}) : ''}</span></a><button class="btn ghost danger" data-deld="${esc(d.id)}">Delete</button></li>`).join('')}</ul>` : '<p class="small">No drafts yet.</p>'}</section>
   <div id="dzver"></div>
   <section class="upcard"><h2>My sessions <a class="small" href="#library">Open my library</a></h2>${mine.length ? `<ul class="dzlist">${mine.map(s => `<li><a href="#${esc(s.id)}"><b>${esc(s.title)}</b><span>${s.up.priv ? '<em class="vtag priv">Private</em>' : '<em class="vtag">Public</em>'}${esc(A.topic(s.topic).name)} · ${esc(G.levels[s.level].name)}</span></a><a class="btn" href="#design-up-${esc(s.up.sid)}">Edit</a></li>`).join('')}</ul>` : '<p class="small">Nothing saved yet.</p>'}</section>
  </div>`;
  const toggle = (btn, panel, other, otherBtn) => { if (!btn) return; btn.onclick = () => { const p = $(panel), open = p.hidden; p.hidden = !open; btn.setAttribute('aria-expanded', String(open)); const o = $(other); if (open && o) { o.hidden = true; const ob = $(otherBtn); if (ob) ob.setAttribute('aria-expanded', 'false'); } }; };
  toggle($('#dzvidopen'), '#dzvid', '#dzfile', '#dzfileopen');
  toggle($('#dzfileopen'), '#dzfile', '#dzvid', '#dzvidopen');
  let picked = [];
  const fl = $('#dzflist'), fgo = $('#dzfgo');
  const drawFiles = () => {
    if (!fl) return;
    fl.innerHTML = picked.map((f, k) => `<li><span>${k + 1}. ${esc(f.name)}</span><span class="dzfb"><button class="ib" data-fup="${k}" aria-label="Move up" ${k ? '' : 'disabled'}>↑</button><button class="ib" data-frm="${k}" aria-label="Remove ${esc(f.name)}">×</button></span></li>`).join('');
    fgo.disabled = !picked.length;
    fl.querySelectorAll('[data-frm]').forEach(b => b.onclick = () => { picked.splice(+b.dataset.frm, 1); drawFiles(); });
    fl.querySelectorAll('[data-fup]').forEach(b => b.onclick = () => { const k = +b.dataset.fup; [picked[k - 1], picked[k]] = [picked[k], picked[k - 1]]; drawFiles(); });
  };
  const fin = $('#dzfiles');
  if (fin) fin.onchange = () => {
    const st3 = $('#dzfst'); st3.classList.remove('bad'); st3.textContent = '';
    for (const f of fin.files) {
      if (!/^image\//.test(f.type) && f.type !== 'application/pdf' && !/\.pdf$/i.test(f.name)) { st3.textContent = f.name + ' is not a photo or PDF, so it was skipped.'; st3.classList.add('bad'); continue; }
      if (f.size > 25e6) { st3.textContent = f.name + ' is too big (over 25 MB).'; st3.classList.add('bad'); continue; }
      if (picked.length < 6) picked.push(f); else { st3.textContent = 'Up to 6 files at a time.'; st3.classList.add('bad'); }
    }
    fin.value = ''; drawFiles();
  };
  if (fgo) fgo.onclick = async () => {
    const st3 = $('#dzfst'); if (!picked.length) return;
    fgo.disabled = true; st3.classList.remove('bad');
    try {
      const out = await S().draftFromFiles(picked, {notes: $('#dzfnote').value.trim()}, t => { st3.textContent = t; });
      if (!location.hash.startsWith('#design')) return;
      const f = withPV(fromStore(out)); if (!f.author) f.author = savedName();
      picked = [];
      startEdit(f, null, null);
      await saveDraft();
      const s3 = $('#dzaist'); if (s3) s3.textContent = 'Built from your files. Check everything below, especially the diagrams.';
    } catch (e) { fgo.disabled = false; st3.textContent = S().errText(e); st3.classList.add('bad'); }
  };
  const yt = $('#dzytgo');
  // Links from sites that don't let other apps open their videos get a "save it, then upload it" tip.
  const SAVE_TIPS = {
    tiktok: 'TikTok links can\'t be opened directly. In TikTok, tap Share → Save video, then upload the file below.',
    instagram: 'Instagram links can\'t be opened directly. For your own Reel, open it → ⋯ → Download. For someone else\'s, ask them for the video or screen-record it, then upload the file below.',
    facebook: 'Facebook links can\'t be opened directly. For your own video, open it → ⋯ → Download video. Otherwise ask the owner for the file or screen-record it, then upload it below.',
    x: 'X (Twitter) links can\'t be opened directly. Save the video to your phone, then upload the file below.',
    other: 'Only YouTube links can be opened directly. Save the video to your phone or computer, then upload the file below.'
  };
  const siteOf = u => /tiktok\.com/i.test(u) ? 'tiktok' : /instagram\.com|instagr\.am/i.test(u) ? 'instagram' : /facebook\.com|fb\.watch|fb\.com/i.test(u) ? 'facebook' : /(^|\/\/|\.)(x|twitter)\.com/i.test(u) ? 'x' : /youtu\.?be/i.test(u) ? 'youtube' : u ? 'other' : '';
  let vids = [], vidRefs = null;   // chosen video files (in order), and the copies Google already has
  const help = $('#dzythelp'), yin = $('#dzyt');
  if (yin) yin.oninput = () => { const k = siteOf(yin.value.trim()); help.hidden = !k || k === 'youtube'; help.textContent = SAVE_TIPS[k] || ''; };
  const mm = d => isFinite(d) ? Math.floor(d / 60) + ':' + String(Math.round(d % 60)).padStart(2, '0') : '';
  const drawVids = () => {
    const ul = $('#dzytlist'); if (!ul) return;
    ul.innerHTML = vids.map((v, k) => `<li><span>${k + 1}. ${esc(v.f.name)}${v.d ? ' · ' + mm(v.d) : ''}</span><span class="dzfb"><button class="ib" data-vup="${k}" aria-label="Move up" ${k ? '' : 'disabled'}>↑</button><button class="ib" data-vrm="${k}" aria-label="Remove ${esc(v.f.name)}">×</button></span></li>`).join('');
    ul.querySelectorAll('[data-vrm]').forEach(b => b.onclick = () => { vids.splice(+b.dataset.vrm, 1); vidRefs = null; drawVids(); });
    ul.querySelectorAll('[data-vup]').forEach(b => b.onclick = () => { const k = +b.dataset.vup; [vids[k - 1], vids[k]] = [vids[k], vids[k - 1]]; vidRefs = null; drawVids(); });
  };
  const yf = $('#dzytfile');
  if (yf) yf.onchange = async () => {
    const st2 = $('#dzytst'), list = [...yf.files]; yf.value = '';
    st2.classList.remove('bad'); st2.textContent = '';
    const bad = t => { st2.textContent = t; st2.classList.add('bad'); };
    for (const f of list) {
      if (vids.length >= 4) { bad('Up to 4 videos at a time.'); break; }
      if (!/^video\//.test(f.type)) { bad(f.name + ' is not a video, so it was skipped.'); continue; }
      if (f.size > 200 * 1024 * 1024) { bad(f.name + ' is over 200 MB. Trim it or save it at a lower quality.'); continue; }
      const d = await new Promise(res => { const el = document.createElement('video'); el.preload = 'metadata'; el.onloadedmetadata = () => { res(el.duration); URL.revokeObjectURL(el.src); }; el.onerror = () => res(NaN); el.src = URL.createObjectURL(f); });
      if (isFinite(d) && d > 600) { bad(f.name + ' is ' + Math.round(d / 60) + ' minutes long. Use videos up to 10 minutes.'); continue; }
      vids.push({f, d: isFinite(d) ? d : 0});
    }
    vidRefs = null; if (vids.length) { yin.value = ''; help.hidden = true; }
    drawVids();
  };
  if (yt) yt.onclick = async () => {
    const url = $('#dzyt').value.trim(), note = $('#dzytnote').value.trim(), st2 = $('#dzytst');
    st2.classList.remove('bad');
    let src = null;
    if (url) {
      const k = siteOf(url);
      if (k !== 'youtube') { st2.textContent = SAVE_TIPS[k]; st2.classList.add('bad'); return; }
      src = url; vids = []; vidRefs = null; drawVids();
    } else if (!vids.length) { st2.textContent = 'Paste a YouTube link or upload a video file first.'; st2.classList.add('bad'); return; }
    yt.disabled = true; $('#dzytrev').hidden = true;
    try {
      if (!src) {
        if (!vidRefs) {
          const refs = [], total = vids.reduce((a, v) => a + v.f.size, 0); let done = 0;
          for (const [k, v] of vids.entries()) {
            const lab = vids.length > 1 ? `Uploading video ${k + 1} of ${vids.length}… ` : 'Uploading the video… ';
            refs.push(await window.GKVideoUpload(v.f, p => { st2.textContent = lab + Math.round((done + p * v.f.size) / total * 100) + '%'; }));
            done += v.f.size;
          }
          vidRefs = refs;
        }
        src = vidRefs.length > 1 ? vidRefs : vidRefs[0];
      }
      const busyMsg = n => { st2.textContent = 'Google\'s video AI is busy. Trying again (' + n + ' of 3)…'; };
      const base = typeof src === 'string' ? {url: src} : {files: Array.isArray(src) ? src : [src]};
      // 1. List the drills with their start and end times. 2. Watch each drill on its own, at a higher frame rate.
      st2.textContent = 'AI is finding each drill in the video…';
      let drills = [];
      try {
        const j = JSON.parse((await window.GKVideo(Object.assign({mode: 'drills'}, base), note, null, busyMsg)).replace(/^```(json)?/m, '').replace(/```\s*$/m, '').trim());
        if (j.gk === false) throw new Error('That video does not seem to show goalkeeper training.');
        const ts = t => String(t || '').split(':').reduce((a, x) => a * 60 + (+x || 0), 0);
        drills = (j.drills || []).map(d => ({name: String(d.name || 'Drill').slice(0, 80), v: Math.max(1, Math.min(4, parseInt(d.v, 10) || 1)), start: Math.max(0, ts(d.start) - 3), end: ts(d.end) + 3})).filter(d => d.end - d.start >= 8).slice(0, 12);
      } catch (e) { if (/goalkeeper training/.test(e.message || '')) throw e; drills = []; }
      let notes = '';
      if (drills.length >= 2) {
        const out = [];
        for (const [k, d] of drills.entries()) {
          const lab = `AI is watching drill ${k + 1} of ${drills.length}: ${d.name}…`;
          st2.textContent = lab;
          try { out.push((await window.GKVideo(Object.assign({seg: {v: d.v, start: d.start, end: d.end}, drill: d.name}, base), note, t => { st2.textContent = lab + ' (' + t.split(/\s+/).length + ' words)'; }, busyMsg)).trim()); }
          catch (e) { if (/goalkeeper training/.test(e.message || '')) continue; throw e; }
        }
        notes = out.join('\n\n');
      }
      if (!notes) {
        // One drill, or the drill list didn't work: watch the whole video in one go.
        st2.textContent = (Array.isArray(src) ? 'AI is watching the ' + src.length + ' videos.' : 'AI is watching the video.') + ' This can take a minute or two…';
        notes = await window.GKVideo(src, note, t => { st2.textContent = 'AI is watching the video and writing up the drills… (' + t.split(/\s+/).length + ' words so far)'; }, busyMsg);
      }
      $('#dzytnotes').value = notes.replace(/\*\*/g, '');
      $('#dzytrev').hidden = false; yt.hidden = true;
      st2.textContent = 'Done watching. Check the write-up below, then build the session.';
      $('#dzytnotes').scrollIntoView({block: 'start', behavior: 'smooth'});
    } catch (e) { yt.disabled = false; st2.textContent = S().errText(e); st2.classList.add('bad'); }
  };
  const again = $('#dzytagain');
  if (again) again.onclick = () => { $('#dzytrev').hidden = true; yt.hidden = false; yt.disabled = false; yt.click(); };
  const build = $('#dzytbuild');
  if (build) build.onclick = async () => {
    const url = $('#dzyt').value.trim(), note = $('#dzytnote').value.trim(), notes = $('#dzytnotes').value.trim(), st2 = $('#dzytst');
    if (!notes) return;
    build.disabled = true; again.disabled = true; st2.classList.remove('bad'); st2.textContent = 'Drafting your session and drawing the diagrams…';
    try {
      const out = await S().draftFromNotes('Notes written from a video' + (url ? ' (' + url + ')' : '') + ' and checked by the coach:\n' + notes + (note ? '\n\nThe coach also asks: ' + note : ''), null, {video: true});
      if (!location.hash.startsWith('#design')) return;
      const f = withPV(fromStore(out)); if (!f.author) f.author = savedName();
      startEdit(f, null, null);
      await saveDraft();
      const s3 = $('#dzaist'); if (s3) s3.textContent = 'Built from the video. Check everything below, especially the diagrams.';
    } catch (e) { build.disabled = false; again.disabled = false; st2.textContent = S().errText(e); st2.classList.add('bad'); }
  };
  const pool = all.concat((G.mine || []).filter(x => !all.includes(x)));
  const hay = x => [x.title, A.topic(x.topic).name, G.levels[x.level] && G.levels[x.level].name, x.fmt === 'one' ? '1-on-1 one' : 'group', x.author, x.moment, x.objective, (x.subs || []).join(' '), x.tech.progs.map(b => b.name).join(' '), x.game && x.game.name].join(' ').toLowerCase();
  let hits = [], sel = -1;
  const q$ = $('#dzq'), box = $('#dzres');
  const close = () => { box.hidden = true; q$.setAttribute('aria-expanded', 'false'); sel = -1; };
  const pick = x => { if (x) location.hash = 'design-copy-' + x.id; };
  const paint = () => box.querySelectorAll('[role=option]').forEach((li, k) => { li.setAttribute('aria-selected', String(k === sel)); if (k === sel) li.scrollIntoView({block: 'nearest'}); });
  const showRes = () => {
    const q = (q$.value || '').trim().toLowerCase(), words = q.split(/\s+/).filter(Boolean);
    if (!words.length) return close();
    hits = pool.filter(x => { const h = hay(x); return words.every(w => h.includes(w)); })
      .sort((a, b) => (b.title.toLowerCase().includes(q) ? 1 : 0) - (a.title.toLowerCase().includes(q) ? 1 : 0)).slice(0, 8);
    sel = -1;
    box.innerHTML = hits.length ? hits.map((x, k) => `<li role="option" id="cpo${k}" data-k="${k}" aria-selected="false"><b>${esc(x.title)}</b><span>${x.up && x.up.priv ? '<em class="vtag priv">Private</em>' : ''}${esc(A.topic(x.topic).name)} · ${esc(G.levels[x.level].name)} · ${x.fmt === 'one' ? '1-on-1' : 'Group'}${x.author ? ' · ' + esc(x.author) : ''}</span></li>`).join('')
      : `<li class="cpnone">No sessions match "${esc(q)}".</li>`;
    box.hidden = false; q$.setAttribute('aria-expanded', 'true');
    box.querySelectorAll('[role=option]').forEach(li => li.onmousedown = e => { e.preventDefault(); pick(hits[+li.dataset.k]); });
  };
  q$.onkeydown = e => {
    if (box.hidden) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(hits.length - 1, sel + 1); paint(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); paint(); }
    else if (e.key === 'Enter') { e.preventDefault(); pick(hits[sel < 0 ? 0 : sel]); }
    else if (e.key === 'Escape') close();
  };
  q$.onblur = () => setTimeout(close, 150);
  q$.onfocus = () => { if (q$.value.trim()) showRes(); };
  q$.oninput = showRes;
  if (st.vCard) st.vCard($('#dzver'));
  document.querySelectorAll('[data-deld]').forEach(b => b.onclick = async () => {
    if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again to delete'; return; }
    try { await st.db.collection('data/users/' + st.me).doc(b.dataset.deld).delete(); } catch (e) {}
  });
}

/* ---------- Video clips that play everywhere ---------- */
const HEVC_TIP = 'This clip is in the iPhone HEVC format, which most computers show as a black screen. Add it from your iPhone or iPad instead (it converts there automatically), or set iPhone Settings → Camera → Formats → Most Compatible and record again.';
// HEVC videos (iPhone's default) name their codec "hvc1" or "hev1" in the file's header boxes.
async function isHEVC(file) {
  if (/hevc|h265/i.test(file.type)) return true;
  const CH = 8 * 1024 * 1024;
  for (let off = 0; off < file.size; off += CH - 3) {
    const b = new Uint8Array(await file.slice(off, Math.min(file.size, off + CH)).arrayBuffer());
    for (let i = 0; i < b.length - 3; i++) if (b[i] === 0x68 && ((b[i + 1] === 0x76 && b[i + 2] === 0x63 && b[i + 3] === 0x31) || (b[i + 1] === 0x65 && b[i + 2] === 0x76 && b[i + 3] === 0x31))) return true;
  }
  return false;
}
const recType = () => typeof MediaRecorder === 'undefined' ? '' : ['video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/mp4;codecs=avc1', 'video/mp4'].find(t => MediaRecorder.isTypeSupported(t)) || '';
// Converting means playing the clip, so it only works where this browser can show HEVC itself (iPhone, iPad, Mac Safari).
const canConvert = () => !!recType() && !!document.createElement('video').canPlayType('video/mp4; codecs="hvc1"');
// Re-record the clip as H.264 by playing it onto a canvas (takes about as long as the clip).
async function toH264(file, dur, onProgress) {
  const url = URL.createObjectURL(file), v = document.createElement('video');
  v.src = url; v.playsInline = true; v.preload = 'auto';
  await new Promise((res, rej) => { v.onloadeddata = res; v.onerror = () => rej(new Error('Could not read that video.')); });
  const k = Math.min(1, 1280 / Math.max(v.videoWidth, v.videoHeight)), cv = document.createElement('canvas');
  cv.width = Math.round(v.videoWidth * k / 2) * 2; cv.height = Math.round(v.videoHeight * k / 2) * 2;
  const g = cv.getContext('2d'), stream = cv.captureStream(30);
  let ac = null;
  try {   // keep the sound if the browser allows it; the clip is still converted without it otherwise
    ac = new (window.AudioContext || window.webkitAudioContext)();
    const dst = ac.createMediaStreamDestination(); ac.createMediaElementSource(v).connect(dst);
    dst.stream.getAudioTracks().forEach(t => stream.addTrack(t));
  } catch (e) { ac = null; }
  const rec = new MediaRecorder(stream, {mimeType: recType(), videoBitsPerSecond: 4e6}), parts = [];
  rec.ondataavailable = e => { if (e.data && e.data.size) parts.push(e.data); };
  const done = new Promise(res => { rec.onstop = res; });
  const draw = () => { g.drawImage(v, 0, 0, cv.width, cv.height); onProgress && onProgress(Math.min(1, v.currentTime / (dur || v.duration || 1))); if (!v.ended && !v.paused) requestAnimationFrame(draw); };
  rec.start(1000);
  try { if (ac) await ac.resume(); await v.play(); }
  catch (e) { v.muted = true; await v.play(); }   // some phones only allow silent playback here
  draw();
  await new Promise(res => { if (v.ended) res(); else v.onended = res; });
  g.drawImage(v, 0, 0, cv.width, cv.height);
  rec.stop(); await done;
  URL.revokeObjectURL(url); if (ac) ac.close();
  const blob = new Blob(parts, {type: 'video/mp4'});
  if (!blob.size) throw new Error('Could not convert that clip. Try recording with Camera → Formats → Most Compatible.');
  return new File([blob], file.name.replace(/\.\w+$/, '') + '.mp4', {type: 'video/mp4'});
}
window.GKClip = {isHEVC, canConvert, toH264, HEVC_TIP};

/* ---------- editor ---------- */
function blockHTML(b, path, i, isGame, kind) {
  const isEnd = kind === 'end';
  const steps = b.seq.map((x, j) => { const [l, t] = splitStep(x); return `<div class="dzstep"><select data-p="${path}.seq.${j}" data-part="l" aria-label="Step label">${LBL.map(v => `<option value="${v}" ${v === l ? 'selected' : ''}>${v || '•'}</option>`).join('')}</select><input data-p="${path}.seq.${j}" data-part="t" value="${esc(t)}" placeholder="What happens in this step" aria-label="Step ${j + 1}"><button class="ib" data-act="upi" data-p="${path}.seq" data-i="${j}" aria-label="Move step up" ${j ? '' : 'disabled'}>↑</button><button class="ib" data-act="deli" data-p="${path}.seq" data-i="${j}" aria-label="Delete step">×</button></div>`; }).join('');
  const cps = b.cp.map((x, j) => `<div class="dzstep cp1"><input data-p="${path}.cp.${j}" value="${esc(x)}" placeholder="Coaching point" aria-label="Coaching point ${j + 1}"><button class="ib" data-act="deli" data-p="${path}.cp" data-i="${j}" aria-label="Delete coaching point">×</button></div>`).join('');
  return `<div class="dzblock" id="dzb-${path.replace(/\./g, '-')}">
   <div class="dzbh"><span class="pn">${isEnd ? 'E' : isGame ? 'G' : 'P' + (i + 1)}</span><input class="dzname" data-p="${path}.name" value="${esc(b.name)}" placeholder="${isEnd ? 'End of session game name' : isGame ? 'In-goal activity name' : 'Progression name'}" aria-label="Name"><input class="dzmin" data-p="${path}.min" value="${esc(b.min)}" placeholder="Time, e.g. 10 min" aria-label="Time">
    ${isEnd ? '<button class="ib" data-act="noend" aria-label="Remove end of session game">×</button>' : isGame ? '<button class="ib" data-act="nogame" aria-label="Remove in-goal block">×</button>' : `<span class="dzbtns"><button class="ib" data-act="upb" data-i="${i}" aria-label="Move up" ${i ? '' : 'disabled'}>↑</button><button class="ib" data-act="dupb" data-i="${i}" aria-label="Duplicate">⧉</button><button class="ib" data-act="delb" data-i="${i}" aria-label="Delete progression" ${D.s.tech.progs.length > 1 ? '' : 'disabled'}>×</button></span>`}</div>
   <div class="dzcols"><div>
    <label>Setup<textarea data-p="${path}.setup" rows="2" placeholder="Organisation: servers, distances, equipment">${esc(b.setup)}</textarea></label>
    <div class="plab">Steps <span class="small">Use letters to match the arrows in your diagram</span></div>${steps}<button class="btn ghost sm" data-act="addi" data-p="${path}.seq">+ Add step</button>
    <label>${isGame ? 'Reps / rotation' : 'Reps and progressions'}<input data-p="${path}.reps" value="${esc(b.reps)}" placeholder="e.g. 3 reps each, then flip sides"></label>
    ${isGame ? `<label>Scoring<input data-p="${path}.score" value="${esc(b.score || '')}" placeholder="How the game is scored"></label>` : ''}
    <div class="plab">Coaching points</div>${cps}<button class="btn ghost sm" data-act="addi" data-p="${path}.cp">+ Add coaching point</button>
   </div><div class="dzdg">${A.dgBox(A.diagram(b.dg || 'G', 'dz' + path).svg, b.dg)}<button class="btn" data-act="draw" data-p="${path}">${b.dg && b.dg !== 'G' ? 'Edit diagram' : 'Draw diagram'}</button>
    <div class="dzclip">${b.vid && b.vid.url ? `<video src="${esc(b.vid.url)}" controls playsinline preload="metadata"></video><button class="btn ghost sm" data-act="rmvid" data-p="${path}">Remove video</button>`
      : `<label class="btn ghost sm">+ Add a video clip<input type="file" accept="video/*" class="dzvidin" data-vp="${path}" hidden></label><span class="small">5 seconds to 3 minutes, up to 250 MB.</span>`}<span class="status" data-vst="${path}" role="status"></span></div></div></div>
  </div>`;
}
// AI drafts can draw every diagram in the 3D pitch view too. The coach's choice is remembered on this device.
const pvPref = () => { try { return localStorage.getItem('gkPV3') !== '0'; } catch (e) { return true; } };
const pvBox = () => window.GKPitch ? `<label class="pvchk"><input type="checkbox" class="dzpv3" ${pvPref() ? 'checked' : ''}> Draw the diagrams in 3D pitch view <span class="small">(you can switch it off per diagram)</span></label>` : '';
function withPV(x) {
  if (!x || !window.GKPitch || !pvPref()) return x;
  for (const b of [...((x.tech && x.tech.progs) || []), x.game, x.end]) if (b && b.dg && b.dg !== 'G' && !window.GKPitch.has(b.dg)) b.dg = 'PV;' + b.dg;
  return x;
}
document.addEventListener('change', e => { if (!e.target.classList || !e.target.classList.contains('dzpv3')) return; try { localStorage.setItem('gkPV3', e.target.checked ? '1' : '0'); } catch (er) {} document.querySelectorAll('.dzpv3').forEach(c => { c.checked = e.target.checked; }); });
function editor() {
  const s = D.s, st = S();
  const pv = D.tab === 'preview';
  $('#view').innerHTML = `<div class="wrap page up dz">
   <div class="dzhead"><a href="#design" class="small">← Design a session</a><h1>${D.pub ? 'Edit a coach session' : 'Design a session'}</h1>
   <div class="tabs" role="tablist"><button role="tab" aria-selected="${!pv}" data-tab="build">Build</button><button role="tab" aria-selected="${pv}" data-tab="preview">Preview</button></div></div>
   ${pv ? `<div id="dzprev">${A.sheetHTML(Object.assign({}, previewObj(), {id: 'preview', n: ''}), true)}</div>` : `

   ${st.hasClaude ? `<section class="upcard ai"><h2>Help me write it</h2><p class="small">${hasContent() ? 'Tell AI what to change, add or tidy up in each part. It edits the session below. Leave a part empty to keep it as it is.' : 'Describe the session in your own words: drills, servers, distances, sequence. AI fills in the form and draws the diagrams. You can change anything afterwards.'}</p>
    <div class="aisec"><label for="dzaiT"><b>Technical</b> <span class="small">${hasContent() ? 'Changes to the technical progressions' : 'The technical progressions (usually 2–3)'}</span></label><textarea id="dzaiT" rows="3" placeholder="${hasContent() ? 'e.g. Add a third progression where S2 plays a live 1v1. Tidy the coaching points.' : 'e.g. Block saves for U12s. GK in a 4-yard mini goal, S1 and S2 6 yards out pass across and shoot. Then a 1v1 from the top of the box.'}"></textarea></div>
    <div class="aisec"><label for="dzaiG"><b>In goal</b> <span class="small">${hasContent() ? 'Changes to the in-goal activity' : 'Optional: the game-like activity in the big goal'}</span></label><textarea id="dzaiG" rows="3" placeholder="${hasContent() ? 'e.g. Make it 3 servers and add a scoring system.' : 'e.g. GK wars: two goals 20 yards apart, GKs score by throwing or kicking, first to 5.'}"></textarea></div>
    <div class="row"><button class="btn" id="dzaigo">${hasContent() ? 'Ask AI to change it' : 'Draft it for me'}</button><span class="status" id="dzaist" role="status"></span></div>${pvBox()}</section>` : ''}
   <section class="upcard"><h2>Basics</h2><div class="ugrid">
    <label class="wide">Coach's name<input data-p="author" value="${esc(s.author || '')}" maxlength="80" placeholder="Your name, shown on the session as Designed by" autocomplete="name"></label>
    <label class="wide">Title<input data-p="title" value="${esc(s.title)}" maxlength="120" placeholder="e.g. Block saves and recovery"></label>
    <label>Topic<select data-p="topic"><option value="">Choose a topic</option>${G.topics.map(t => `<option value="${t.id}" ${s.topic === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>
    <label>Group or 1-on-1<select data-p="fmt"><option value="" ${!s.fmt ? 'selected' : ''}>Choose group or 1-on-1</option><option value="group" ${s.fmt === 'group' ? 'selected' : ''}>Group · 3–6 GKs</option><option value="one" ${s.fmt === 'one' ? 'selected' : ''}>1-on-1 · 1–2 GKs</option></select></label>
    <label>Level<select data-p="level"><option value="">Choose a level</option>${Object.entries(G.levels).map(([k, l]) => `<option value="${k}" ${s.level === k ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select></label>
    <div class="wide tagbox"><label for="dztags">Focus tags</label><input id="dztags" data-p="subs" data-kind="tags" value="${esc(s.subs.join(', '))}" placeholder="Start typing, e.g. smo… then tap a suggestion. Separate tags with commas." autocomplete="off"><div class="tagsug" id="dztagsug" aria-label="Suggested focus tags"></div></div>
    <label class="wide">Objective<textarea data-p="objective" rows="2" maxlength="500" placeholder="One sentence: what the GKs will get better at">${esc(s.objective)}</textarea></label>
    <label class="wide">Equipment<input data-p="equip" value="${esc(s.equip)}" placeholder="Goal, 4 cones, 2 mannequins, balls"></label>
   </div></section>
   <section class="upcard"><h2>Warm-up game <span class="small">5–10 min</span></h2><div class="ugrid">
    <label>Game<select id="dzwarm"><option value="">Coach's choice</option>${G.warmups.map(w => `<option value="${w.id}" ${s.warm && s.warm.id === w.id ? 'selected' : ''}>${esc(w.name)}</option>`).join('')}<option value="custom" ${s.warm && s.warm.id === 'custom' ? 'selected' : ''}>Type my own…</option></select></label>
    <label id="dzwarmcw" ${s.warm && s.warm.id === 'custom' ? '' : 'hidden'}>Your warm-up game<input id="dzwarmc" value="${esc(s.warm && s.warm.name || '')}" maxlength="80" placeholder="e.g. Keeper tennis"></label>
    <label>Today's twist (optional)<input id="dzwarmn" value="${esc(s.warm ? s.warm.note : '')}" placeholder="e.g. Only volleys count" ${s.warm ? '' : 'disabled'}></label>
   </div></section>
   <section class="upcard"><h2>Technical <input class="dzmin" data-p="tech.min" value="${esc(s.tech.min)}" placeholder="~20 min" aria-label="Technical time"></h2>
    ${s.tech.progs.map((b, i) => blockHTML(b, 'tech.progs.' + i, i, false)).join('')}
    ${s.tech.progs.length < 5 ? '<button class="btn" data-act="addb">+ Add progression</button>' : ''}
   </section>
   <section class="upcard"><h2>In goal <span class="small">~20 min</span></h2>
    ${s.game ? blockHTML(s.game, 'game', 0, true) : '<p class="small">No in-goal block yet.</p><button class="btn" data-act="addgame">+ Add in-goal activity</button>'}
   </section>
   <section class="upcard"><h2>End of session game <span class="small">optional</span></h2>
    ${s.end ? blockHTML(s.end, 'end', 0, true, 'end') : '<p class="small">No end of session game yet.</p><button class="btn" data-act="addend">+ Add end of session game</button>'}
   </section>
   <section class="upcard"><h2>Extras <span class="small">optional</span></h2><div class="ugrid">
    <label class="wide">Distribution link<input data-p="dist" value="${esc(s.dist)}" placeholder="How distribution fits into this session"></label>
    <label>Make it easier<input data-p="easier" value="${esc(s.easier)}"></label>
    <label>Make it harder<input data-p="harder" value="${esc(s.harder)}"></label>
    <label class="wide">Questions to ask the GK (one per line)<textarea data-p="q" data-kind="lines" rows="2">${esc(s.q.join('\n'))}</textarea></label>
   </div></section>`}
   ${(!D.pub || D.pub.uid === S().me) ? S().visHTML('dzvis', D.priv) : ''}
   <div class="dzbar"><span class="status" id="dzstatus" role="status">${D.draftId ? 'Draft saved · only you can see it' : 'Not saved yet'}</span><span class="dzbarb">${D.draftId ? '<button class="btn ghost danger" id="dzdel">Delete draft</button>' : ''}<button class="btn ghost" id="dzsave">Save draft</button><button class="btn pri" id="dzpub">${pubLabel()}</button></span></div>
  </div>`;
  bindEditor();
  if (D.focusAI && $('#dzaiT')) { D.focusAI = false; $('#dzaiT').focus(); }
}
const hasContent = () => !!(D.s.title || D.s.tech.progs.some(b => b.seq.some(x => x.trim()) || (b.dg && b.dg !== 'G')));
function previewObj() {
  const c = JSON.parse(JSON.stringify(D.s));
  if (!TOPICS.includes(c.topic)) c.topic = 'ss';
  if (!/^[BAE]$/.test(c.level)) c.level = 'B';
  c.title = c.title || 'Untitled session';
  for (const b of c.tech.progs.concat(c.game ? [c.game] : [], c.end ? [c.end] : [])) { b.seq = b.seq.filter(x => x.trim()); b.cp = b.cp.filter(x => x.trim()); }
  return c;
}
function bindEditor() {
  const v = $('#view');
  v.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { D.tab = b.dataset.tab; editor(); scrollTo(0, 0); });
  v.oninput = e => {
    const el = e.target, p = el.dataset && el.dataset.p; if (!p) return;
    if (el.dataset.part) { const cur = splitStep(get(D.s, p)); if (el.dataset.part === 'l') cur[0] = el.value; else cur[1] = el.value; set(D.s, p, cur[0] ? cur[0] + ' — ' + cur[1] : cur[1]); }
    else if (el.dataset.kind === 'tags') set(D.s, p, el.value.split(',').map(x => x.trim()).filter(Boolean).slice(0, 8));
    else if (el.dataset.kind === 'lines') set(D.s, p, el.value.split('\n').map(x => x.trim()).filter(Boolean).slice(0, 6));
    else set(D.s, p, el.value);
    if (p === 'author') { try { localStorage.setItem('gkCoachName', el.value.slice(0, 80)); } catch (x) {} }
    if (p === 'topic' || p === 'subs') tagSug();
    scheduleSave();
  };
  v.onchange = v.oninput;
  tagSug();
  const w = $('#dzwarm'), wn = $('#dzwarmn');
  if (w) {
    const wc = $('#dzwarmc'), wcw = $('#dzwarmcw');
    w.onchange = () => { D.s.warm = w.value ? {id: w.value, note: wn.value, ...(w.value === 'custom' ? {name: wc.value.slice(0, 80)} : {})} : null; wn.disabled = !w.value; wcw.hidden = w.value !== 'custom'; if (w.value === 'custom') wc.focus(); scheduleSave(); };
    wc.oninput = e => { e.stopPropagation(); if (D.s.warm) D.s.warm.name = wc.value.slice(0, 80); scheduleSave(); };
    wn.oninput = e => { e.stopPropagation(); if (D.s.warm) D.s.warm.note = wn.value.slice(0, 200); scheduleSave(); };
  }
  v.onclick = e => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    e.preventDefault();
    const act = b.dataset.act, p = b.dataset.p, i = +b.dataset.i, progs = D.s.tech.progs;
    if (act === 'addi') get(D.s, p).push('');
    else if (act === 'deli') { const a = get(D.s, p); a.splice(i, 1); if (!a.length) a.push(''); }
    else if (act === 'upi') { const a = get(D.s, p); [a[i - 1], a[i]] = [a[i], a[i - 1]]; }
    else if (act === 'addb') progs.push(blk('Activity ' + (progs.length + 1)));
    else if (act === 'delb') progs.splice(i, 1);
    else if (act === 'upb') [progs[i - 1], progs[i]] = [progs[i], progs[i - 1]];
    else if (act === 'dupb') progs.splice(i + 1, 0, JSON.parse(JSON.stringify(progs[i])));
    else if (act === 'addgame') D.s.game = blk('In-goal game', true);
    else if (act === 'nogame') D.s.game = null;
    else if (act === 'addend') D.s.end = blk('End of session game', true);
    else if (act === 'noend') D.s.end = null;
    else if (act === 'rmvid') { const bk = get(D.s, p); delete bk.vid; }
    else if (act === 'draw') {
      const bk = get(D.s, p);
      return window.GKEditor.open(bk.dg || 'G', {title: 'Diagram · ' + (bk.name || 'Activity'), onSave: dg => { bk.dg = S().dgs(dg) || 'G'; scheduleSave(); const y = scrollY; editor(); scrollTo(0, y); }});
    } else return;
    scheduleSave();
    const y = scrollY; editor(); scrollTo(0, y);
  };
  v.addEventListener('change', async e => {
    const inp = e.target.closest('.dzvidin'); if (!inp) return;
    e.stopPropagation();
    const file = inp.files[0], path = inp.dataset.vp, st2 = v.querySelector(`[data-vst="${path}"]`);
    const say = (t, bad) => { if (st2) { st2.textContent = t; st2.classList.toggle('bad', !!bad); } };
    if (!file) return;
    if (!/^video\//.test(file.type)) return say('Choose a video file (MP4 or MOV).', true);
    if (file.size > 250 * 1024 * 1024) return say('That video is over 250 MB. Trim it or record at 720p, then try again.', true);
    say('Checking the length…');
    const dur = await new Promise(res => { const el = document.createElement('video'); el.preload = 'metadata'; el.onloadedmetadata = () => { res(el.duration); URL.revokeObjectURL(el.src); }; el.onerror = () => res(NaN); el.src = URL.createObjectURL(file); });
    if (!isFinite(dur)) return say(await isHEVC(file) ? HEVC_TIP : 'Could not read that video. Try an MP4 file.', true);
    if (dur < 4.5) return say(`That clip is ${Math.round(dur * 10) / 10} seconds. Clips need to be at least 5 seconds.`, true);
    if (dur > 181) return say(`That clip is ${Math.floor(dur / 60)}:${String(Math.round(dur % 60)).padStart(2, '0')}. Clips can be up to 3 minutes.`, true);
    inp.disabled = true;
    try {
      // iPhones record in HEVC, which most computers can't show (black picture). Convert those to H.264 first.
      let up = file;
      if (await isHEVC(file)) {
        if (!canConvert()) { inp.disabled = false; return say(HEVC_TIP, true); }
        say('Converting so it plays on every device… 0%. Keep this page open.');
        up = await toH264(file, dur, p => say('Converting so it plays on every device… ' + Math.round(p * 100) + '%. Keep this page open.'));
      }
      say('Uploading… this can take a minute on a phone connection. Keep this page open.');
      const assets = await window.claude.use('assets'), r = await assets.upload(up);
      const bk = get(D.s, path); bk.vid = {url: r.url, dur: Math.round(dur), name: file.name.slice(0, 120)};
      scheduleSave(); const y = scrollY; editor(); scrollTo(0, y);
    } catch (er) { inp.disabled = false; say('Upload failed: ' + S().errText(er), true); }
  });
  $('#dzsave').onclick = () => saveDraft();
  $('#dzpub').onclick = () => publish();
  S().bindVis('dzvis', v => { D.priv = v; const b = $('#dzpub'); if (b) b.textContent = pubLabel(); scheduleSave(); });
  const del = $('#dzdel');
  if (del) del.onclick = async () => {
    if (del.dataset.sure !== '1') { del.dataset.sure = '1'; del.textContent = 'Tap again to delete'; return; }
    clearTimeout(D.saveT);
    try { await S().db.collection('data/users/' + S().me).doc(D.draftId).delete(); } catch (e) {}
    D.s = null; D.draftId = null; D.pub = null; location.hash = 'design';
  };
  const ai = $('#dzaigo');
  if (ai) ai.onclick = async () => {
    const tech = $('#dzaiT').value.trim(), goal = $('#dzaiG').value.trim();
    if (!tech && !goal) { const s2 = $('#dzaist'); s2.textContent = 'Write your notes in the Technical or In goal section first.'; s2.classList.add('bad'); return; }
    // the two sections tell AI which part of the session each note is for
    const notes = hasContent()
      ? [tech ? 'Changes to the TECHNICAL part (tech.progs): ' + tech : 'Keep the TECHNICAL part (tech.progs) exactly as it is.', goal ? 'Changes to the IN GOAL part ("game"): ' + goal : 'Keep the IN GOAL part ("game") exactly as it is.'].join('\n')
      : ['TECHNICAL (put these in tech.progs, one block per activity):', tech || '(none given: write 2 technical progressions that build towards the in-goal activity below)', '', 'IN GOAL (put this in "game", the in-goal activity; set "game" to null only if this is empty):', goal || '(none: "game" is null)'].join('\n');
    ai.disabled = true; const s2 = $('#dzaist'); s2.classList.remove('bad'); s2.textContent = hasContent() ? 'AI is making the changes…' : 'AI is drafting your session…';
    try {
      const keep = {topic: D.s.topic, level: D.s.level, fmt: D.s.fmt};
      const out = await S().draftFromNotes(notes, hasContent() ? previewObj() : null);
      D.s = withPV(fromStore(out));
      if (keep.topic) D.s.topic = keep.topic;
      if (keep.level) D.s.level = keep.level;
      D.s.fmt = keep.fmt || D.s.fmt || '';
      scheduleSave(); editor();
      const s3 = $('#dzaist'); if (s3) s3.textContent = 'Done. Check everything below, especially the diagrams.';
    } catch (e) { ai.disabled = false; s2.textContent = S().errText(e); s2.classList.add('bad'); }
  };
}
const pubLabel = () => D.pub && !!D.pub.priv === D.priv ? 'Save changes' : D.priv ? 'Save to my library' : 'Publish';
async function publish() {
  const s = D.s, miss = [];
  if (!(s.author || '').trim()) miss.push('your name');
  if (!s.title.trim()) miss.push('a title');
  if (!TOPICS.includes(s.topic)) miss.push('a topic');
  if (!/^[BAE]$/.test(s.level)) miss.push('a level');
  if (s.fmt !== 'one' && s.fmt !== 'group') miss.push('group or 1-on-1');
  if (!s.tech.progs.some(b => b.seq.some(x => x.trim()))) miss.push('at least one step');
  if (miss.length) return status('Add ' + miss.join(', ') + ' before publishing.', true);
  const b = $('#dzpub'); b.disabled = true; status(D.priv ? 'Saving…' : 'Publishing…');
  try {
    clearTimeout(D.saveT);
    const out = previewObj();
    for (const k of out.tech.progs.concat(out.game ? [out.game] : [], out.end ? [out.end] : [])) if (k.dg === 'G') k.dg = '';
    const sid = await S().publish(out, D.pub, D.priv);
    if (D.draftId) { try { await S().db.collection('data/users/' + S().me).doc(D.draftId).delete(); } catch (e) {} }
    D.s = null; D.draftId = null; D.pub = null; D.priv = false;
    location.hash = 'up-' + sid;
  } catch (e) { b.disabled = false; status('Could not publish: ' + S().errText(e), true); }
}
}
